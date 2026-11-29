// Portable user-profile paths for document file-select values only.
import path from 'node:path';
const token = '%USERPROFILE%';
const isWindowsPath = v => /^[A-Za-z]:[\\/]|^\\\\/.test(v);
function profileInfo(profile) {
  if (!profile) return null;
  const windows = isWindowsPath(profile);
  const api = windows ? path.win32 : path.posix;
  if (!api.isAbsolute(profile)) return null;
  const root = api.normalize(profile).replace(/[\\/]+$/, '') || api.sep;
  return {windows,api,root};
}
export function portableFilePath(value, profile=process.env.USERPROFILE) {
  if (typeof value !== 'string' || !value) return value;
  const info=profileInfo(profile);
  if (!info) return value;
  const {windows,api,root}=info;
  if (/^%USERPROFILE%(?:[\\/]|$)/i.test(value)) {
    const tail=value.slice(token.length).replace(/^[\\/]+/, '');
    return token+(tail?api.sep+tail.replace(/[\\/]/g,api.sep):'');
  }
  if (!api.isAbsolute(value) || (windows && !isWindowsPath(value))) return value;
  const actual=api.normalize(value);
  const fold=v=>windows?v.toLowerCase():v;
  const prefix=root.endsWith(api.sep)?root:root+api.sep;
  if (fold(actual)===fold(root)) return token;
  if (fold(actual).startsWith(fold(prefix))) return token+api.sep+actual.slice(prefix.length);
  return value;
}
export function expandFilePath(value, profile=process.env.USERPROFILE) {
  if (typeof value !== 'string' || !/^%USERPROFILE%(?:[\\/]|$)/i.test(value)) return value;
  const info=profileInfo(profile);
  if (!info) throw new Error('USERPROFILE が設定されていません');
  const tail=value.slice(token.length).replace(/^[\\/]+/,'').replace(/[\\/]/g,info.api.sep);
  return tail?info.api.join(info.root,tail):info.root;
}
