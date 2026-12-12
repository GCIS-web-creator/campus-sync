// Browser-only alias for Node.js built-ins referenced by optional package paths.
// These functions deliberately fail if a Node-only code path is reached in the browser.
const unavailable = () => {
  throw new Error('Node.js built-in APIs are unavailable in the browser bundle.');
};

const emptyModule = {};
export default emptyModule;
export const readFile = unavailable;
export const readFileSync = unavailable;
export const writeFile = unavailable;
export const writeFileSync = unavailable;
export const existsSync = unavailable;
export const statSync = unavailable;
export const createReadStream = unavailable;
export const join = unavailable;
export const resolve = unavailable;
export const dirname = unavailable;
export const basename = unavailable;
export const extname = unavailable;
export const normalize = unavailable;
export const isAbsolute = unavailable;
export const relative = unavailable;
export const createHash = unavailable;
export const randomBytes = unavailable;
export const randomUUID = unavailable;
export const webcrypto = undefined;
