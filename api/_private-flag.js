// api/_private-flag.js — is this build the private version (https://next.knoxknowsapp.com)?
// Always false in git. The private version's deploy script switches it to true
// in its own copy, so the live site can never turn into the private version.
export const PRIVATE_BUILD = false;
export const isPrivateBuild = () => PRIVATE_BUILD === true || process.env.KNOX_PRIVATE_VERSION === "1";
