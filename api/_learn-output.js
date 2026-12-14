// Structured provider output, translated into the existing saved-lesson format.
// The renderer/history/bot keep one canonical representation.
const properties = {
  goals:{type:'array',items:{type:'string',pattern:'^[^|\\r\\n]{3,64}$'},minItems:1,maxItems:6},
  part:{type:'integer',minimum:1,maximum:6}, practiceIndex:{type:'integer',minimum:0,maximum:12},
  assessment:{type:'string',enum:['new','correct','partial','retry','help'],description:'Classify the current student attempt before writing feedback. Correct choice/value with false reasoning MUST be partial, not retry. Wrong choice with a useful correct step is also partial. Help requests without an attempt are help. New tasks without an attempt are new.'},
  reviewFocus:{type:'string'},
  body:{type:'string',description:'Brief teaching/feedback. For partial, first identify the correct part, then the precise gap. Do not call the whole response wrong when its conclusion was right.'},
  keyIdea:{type:'string'}, graph:{type:'string'}, visual:{type:'string'},
  question:{type:'string'}, choices:{type:'array',items:{type:'string'},maxItems:4}, video:{type:'string'},
  recap:{type:'string'}, watchOut:{type:'string'}, topic:{type:'string'},
  // Mega Knox with Simulations on (Dec 1): one hands-on simulation, same templates as Ask Knox ('' when unused).
  sim:{type:'string'},
};
export const LEARN_RESPONSE_FORMAT={type:'json_schema',json_schema:{name:'knox_learn_reply',strict:true,
  schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}};
// Whiteboard (January): the same lesson reply plus a board Knox draws live, step by
// step (whiteboard.js). Only Whiteboard lessons ask for it, so plain Learn is unchanged.
const BOARD={type:'object',additionalProperties:false,required:['title','steps'],properties:{
  title:{type:'string'},
  steps:{type:'array',maxItems:8,items:{type:'object',additionalProperties:false,required:['say','draw'],properties:{
    say:{type:'string'},draw:{type:'array',maxItems:4,items:{type:'string'}}}}}}};
export const LEARN_BOARD_FORMAT={type:'json_schema',json_schema:{name:'knox_learn_board_reply',strict:true,
  schema:{type:'object',properties:{...properties,board:BOARD},required:[...Object.keys(properties),'board'],additionalProperties:false}}};
// The drawing commands the board knows (whiteboard.js draws them; anything else is dropped).
export const BOARD_COMMANDS=['write','note','circle','cross','underline','box','arrow','flow','cycle','list','compare','timeline','graph','picture'];
const BOARD_CMD=new RegExp('^(?:'+BOARD_COMMANDS.join('|')+')\\b','i');
// → "Board: title" + "Say: …" / "Draw: …" lines (the saved form), or [] when there's no board.
function boardLines(board){
  if(!board||typeof board!=='object'||!Array.isArray(board.steps))return [];
  const out=[];
  for(const st of board.steps.slice(0,8)){
    if(!st||typeof st!=='object')continue;
    const say=line(String(st.say||''),300).replace(/^say\s*:\s*/i,'');
    const draws=(Array.isArray(st.draw)?st.draw:[]).map(d=>line(String(d||''),160).replace(/^draw\s*:\s*/i,'')).filter(d=>BOARD_CMD.test(d)).slice(0,4);
    if(!say&&!draws.length)continue;
    out.push('Say: '+(say||'…'),...draws.map(d=>'Draw: '+d));
  }
  return out.length?['Board: '+(line(String(board.title||''),60)||'Whiteboard'),...out]:[];
}
export const LEARN_OUTPUT_INSTRUCTION='Return JSON matching the knox_learn_reply schema. These JSON fields replace the old text marker lines; do not put metadata labels in body. body is the brief teaching/feedback only, question is the ONE student task (empty only on completion), goals is the fixed 1–6 exact goal titles, part is current goal, practiceIndex is 0 unless a counted practice set, and assessment grades the actual current student attempt. keyIdea/graph/visual/video/recap/watchOut/topic/reviewFocus/sim are empty strings when unused (sim is always empty unless a Simulations instruction says otherwise). Do not draw ASCII art or fenced text diagrams: use visual="fraction | 2/3" for a proper fraction model with denominator up to 12, or visual="process | first stage | next stage | final stage" for a genuine linear sequence. Use a relevant native diagram when a student requests it, without giving away their unearned calculation. Never put the same question in body and question. A completed recap has no question or choices. Write general skill labels/notes, never personal details or worksheet quotes.';
// Every Simulation Lab sim (api/_sim-build.js SIM_CATALOG; tests/sims.mjs keeps them in step).
const SIM_TYPES=/^(?:equation|line|parabola|triangle|sine|exponential|fraction|unitcircle|projectile|freefall|pendulum|spring|motion|interest|probability|population|ohm|gas|ph|wave|orbit|seasons|supply|punnett|normal|ramp)\s*(?:\|[^|\n]{0,180})?$/;
const MARKER=/^\s*(?:[-*•]\s+)?\**(?:choices|progress|practice|lesson plan|recap|watch out|topic|key idea|graph|video|visual|your turn|assessment|review focus|board)\**\s*:.*$/gmi;
const line=(text,max)=>text.replace(/[\r\n]+/g,' ').trim().slice(0,max);
export function decodeLearnOutput(text,state={}) {
  // Compatible with old provider adapters and old plain-text test fixtures.
  // Official Structured Outputs requests return the JSON branch below.
  if(typeof text!=='string'||!text.trim().startsWith('{'))return text;
  const value=JSON.parse(text);
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(properties,k)&&k!=='board')||
    Object.entries(properties).some(([key,spec])=>key==='sim'&&value.sim===undefined?false:spec.type==='string'?typeof value[key]!=='string':
      spec.type==='integer'?!Number.isInteger(value[key]):!Array.isArray(value[key]))||
    !properties.assessment.enum.includes(value.assessment)||value.goals.length<1||value.goals.length>6||
    value.goals.some(s=>typeof s!=='string'||s.trim().length<3||s.length>64||/[|\r\n]/.test(s))||
    new Set(value.goals.map(s=>s.trim().toLowerCase())).size!==value.goals.length||
    value.part<1||value.part>value.goals.length||value.practiceIndex<0||value.practiceIndex>12||
    value.choices.length>4||value.choices.some(s=>typeof s!=='string')||value.body.length>90000)throw new Error('Invalid Learn reply structure');
  const body=value.body.replace(MARKER,'').trim();
  const question=line(value.question,1000),recap=line(value.recap,1000);
  const choices=value.choices.map(s=>line(s,240).replace(/\|/g,'∣')).filter(Boolean);
  if(!question&&!recap&&choices.length<2)throw new Error('Learn reply has no next action');
  const visual=line(value.visual,360),graph=visual?'':line(value.graph,200);
  // Only for students with Simulations on, and only a known template.
  const sim=state.sims?line(value.sim||'',200).replace(/^sim\s*:\s*/i,''):'';
  const simOk=SIM_TYPES.test(sim);
  return [body,...boardLines(value.board),value.keyIdea?'Key idea: '+line(value.keyIdea,400):'',graph?'Graph: '+graph:'',visual?'Visual: '+visual:'',
    value.video?'Video: '+line(value.video,80):'',simOk?'Sim: '+sim:'',question?'Your turn: '+question:'',choices.length>=2?'Choices: '+choices.join(' | '):'',
    recap?'Recap: '+recap:'',value.watchOut?'Watch out: '+line(value.watchOut,400):'',value.topic?'Topic: '+line(value.topic,80):'',
    'Lesson plan: '+value.goals.map(s=>s.trim()).join(' | '),'Progress: '+value.part+'/'+value.goals.length,
    state.practiceTotal?'Practice: '+Math.max(1,value.practiceIndex||state.practiceN||1)+'/'+state.practiceTotal:'',
    'Assessment: '+value.assessment,['partial','retry'].includes(value.assessment)&&value.reviewFocus?'Review focus: '+line(value.reviewFocus,160):''].filter(Boolean).join('\n');
}
