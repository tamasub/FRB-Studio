// Draft registration gate. Only a ViewDef declaration opts in.
// Evaluation is owned by CV Runtime and the existing Constraint Resolution/evaluator.
async function runLogosRegistrationGate(definition, serialized) {
  if (!definition?.cross_field_registration) return true;
  globalThis.FRBLogosRegistrationLastResult = null;
  const fail = (message, detail) => {
    setStatus(message, { kind: 'error', title: '関連項目チェック', sticky: true, toast: false });
    if (typeof showStudioConfirmDialog === 'function') {
      void showStudioConfirmDialog({ title: '関連項目チェック（Draft試験）', message,
        detail, okText: '閉じる', cancelText: '戻る', danger: true });
    }
    return false;
  };
  try {
    if (definition.cross_field_registration.mode !== 'draft_test') throw new Error('未対応の登録チェックモード');
    const document = JSON.parse(serialized);
    const native = window.FRBStudioNativeHost;
    if (!native?.isAvailable?.()) throw new Error('NativeShellが必要です');
    const response = await native.invoke('process.runProfile', {
      profile_id: 'logos_registration_check',
      stdin_json: { target_view_def: document.view_def, document }
    }, { timeoutMs: 40000 });
    if (!response?.success) throw new Error(response?.stderr || 'CV実行に失敗しました');
    const result = JSON.parse(response.stdout);
    globalThis.FRBLogosRegistrationLastResult = result;
    if (result?.status !== 'READY' || result.mode !== 'draft_test' ||
        typeof result.accepted !== 'boolean' || !Array.isArray(result.errors) ||
        !Array.isArray(result.checks) || !result.checks.length ||
        !result.checks.every(check => ['ACCEPT','REJECT'].includes(check?.actual?.outcome)) ||
        result.accepted !== (result.errors.length === 0) ||
        result.accepted !== result.checks.every(check => check.actual.outcome === 'ACCEPT')) {
      throw new Error(result?.message || 'CV評価結果を確定できません');
    }
    if (result.accepted) return true;
    const operand = value => value?.state === 'VALUE' ? JSON.stringify(value.value) : '未設定';
    const detail = result.errors.map(error => [
      error.logos,
      '入力値: ' + operand(error.operands?.left) + ' / ' + operand(error.operands?.right),
      'Condition: ' + error.condition_id,
      '理由: ' + error.reason_code
    ].join('\n')).join('\n\n');
    return fail('関連項目チェックエラー：条件を満たしていないため保存しませんでした。', detail);
  } catch (error) {
    return fail('関連項目チェックを実行できないため保存しませんでした。', String(error?.message || error));
  }
}
