// Answers that show while Knox writes them (Ask Knox on the website, Dec 16).
//
// The page sends stream: true. The reply is then one JSON object per line:
//   {type:'delta', text}        the next piece of the answer, as written
//   {type:'status', status}     'searching' while Knox looks something up (before any text)
//   {type:'reset'}              start the preview over (a lookup that broke off part-way)
//   {type:'done', …}            the finished reply: the same fields as the usual JSON reply
//   {type:'error', status, …}   it failed after text was already showing: the usual error fields
// Nothing is written until the first piece of the answer is ready, so every earlier
// error (sign-in, limits…) is still a normal JSON reply with its status code.

export const STREAM_TYPE = 'application/x-ndjson; charset=utf-8';

export function liveWriter(res, { every = 40 } = {}) {
  let started = false, held = false, wrote = false, closed = false, buf = '', timer = null, waitingStatus = null;
  const line = obj => {
    if (closed || res.writableEnded || res.destroyed) return;
    if (!started) {
      started = true;
      res.writeHead(200, { 'Content-Type': STREAM_TYPE, 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    }
    try { res.write(JSON.stringify(obj) + '\n'); } catch { closed = true; } // the student left: nothing more to send
  };
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (held || !buf) return;
    const text = buf;
    buf = ''; wrote = true;
    line({ type: 'delta', text });
  };
  return {
    get started() { return started; },
    // Held: pieces wait (nothing shows) until release(), e.g. until the small-talk check answers.
    hold() { held = true; },
    release() {
      held = false;
      if (waitingStatus && !wrote && !buf) line({ type: 'status', status: waitingStatus });
      waitingStatus = null;
      flush();
    },
    delta(text) {
      if (typeof text !== 'string' || !text) return;
      buf += text;
      if (held) return;
      if (!wrote) flush(); // the first words show at once
      else if (!timer) timer = setTimeout(flush, every); // then a few pieces per line, not one line per word
    },
    status(status) {
      if (wrote || buf) return; // only before the answer starts
      if (held) { waitingStatus = status; return; }
      line({ type: 'status', status });
    },
    reset() {
      if (timer) { clearTimeout(timer); timer = null; }
      buf = '';
      if (wrote) { wrote = false; line({ type: 'reset' }); }
    },
    end(obj) {
      if (obj?.type === 'done') flush(); // the last words, then the finished reply
      if (timer) { clearTimeout(timer); timer = null; }
      buf = '';
      line(obj);
      closed = true;
      try { res.end(); } catch {}
    },
  };
}

// Server-sent events from OpenAI: calls onEvent with each event's JSON.
export async function readSse(response, onEvent) {
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buf = '';
  const take = block => {
    const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).replace(/^ /, '')).join('\n');
    if (!data || data === '[DONE]') return;
    let event;
    try { event = JSON.parse(data); } catch { return; }
    onEvent(event);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replace(/\r/g, '');
    for (let i; (i = buf.indexOf('\n\n')) >= 0;) { take(buf.slice(0, i)); buf = buf.slice(i + 2); }
  }
  buf += decoder.decode().replace(/\r/g, '');
  if (buf.trim()) take(buf);
}

// A streamed chat completion, put back together in the shape of the usual reply
// ({ choices: [{ message, finish_reason }], usage }), so everything after it is unchanged.
export async function readChatStream(response, onDelta = () => {}) {
  let content = '', refusal = '', finish = null, usage;
  await readSse(response, event => {
    const choice = event.choices?.[0];
    const piece = choice?.delta?.content;
    if (typeof piece === 'string' && piece) { content += piece; onDelta(piece); }
    if (typeof choice?.delta?.refusal === 'string') refusal += choice.delta.refusal;
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (event.usage) usage = event.usage;
  });
  return { choices: [{ message: { content, ...(refusal ? { refusal } : {}) }, finish_reason: finish }], ...(usage ? { usage } : {}) };
}

// A streamed answer with web search (the Responses API): the finished response
// (the same object the usual reply is), or a failed one if the stream broke off.
export async function readResponsesStream(response, { onDelta = () => {}, onSearch = () => {} } = {}) {
  let final = null;
  await readSse(response, event => {
    if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') onDelta(event.delta);
    else if (/^response\.web_search_call\.(in_progress|searching)$/.test(event.type || '')) onSearch();
    else if (/^response\.(completed|incomplete|failed)$/.test(event.type || '') && event.response) final = event.response;
  });
  return final || { status: 'failed', output: [] };
}
