import test from 'node:test';
import assert from 'node:assert/strict';
import {portableFilePath,expandFilePath} from '../../components/generic_editor/file_path_contract.mjs';
const home='C:\\Users\\tsub-';
test('profile segment boundaries, Windows case folding, token roundtrip and no unrelated conversion',()=>{
  assert.equal(portableFilePath('c:/USERS/TSUB-/Downloads/a.zip',home),'%USERPROFILE%\\Downloads\\a.zip');
  assert.equal(portableFilePath(home,home),'%USERPROFILE%');
  assert.equal(portableFilePath('%userprofile%/Downloads/a.zip',home),'%USERPROFILE%\\Downloads\\a.zip');
  for(const v of ['C:\\Users\\tsub-other\\a.zip','D:\\foo.zip','relative.zip','%TEMP%\\foo.zip','', 'C:\\Users\\tsub-\\..\\other\\a.zip'])assert.equal(portableFilePath(v,home),v);
  assert.equal(expandFilePath('%USERPROFILE%\\Downloads\\日本語.zip',home),home+'\\Downloads\\日本語.zip');
  assert.equal(expandFilePath('%USERPROFILE%',home),home);
  assert.equal(expandFilePath('%USERPROFILE%other\\foo.zip',home),'%USERPROFILE%other\\foo.zip');
  assert.throws(()=>expandFilePath('%USERPROFILE%\\a.zip',''),/USERPROFILE/);
});
