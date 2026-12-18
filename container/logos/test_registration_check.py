import unittest
from copy import deepcopy
from .engine.registration_check import read_asset, run_registration, compile_condition

DATA = 'samples/frb_fft_field_definition_sample_data_v0_1_analysis_dates.json'


class RegistrationCheckTest(unittest.TestCase):
    def setUp(self):
        self.document = read_asset('fielddefs', DATA)
        self.request = {'target_view_def': self.document['view_def'], 'document': self.document}

    def test_actual_reversed_sample(self):
        result = run_registration(self.request)
        self.assertEqual(result['status'], 'READY')
        self.assertFalse(result['accepted'])
        self.assertEqual(result['checks'][0]['actual']['reason_code'], 'CROSS_FIELD_RELATION_REJECTED')
        self.assertEqual(result['checks'][0]['resolution']['status'], 'PARTIAL')
        self.assertEqual(result['checks'][0]['cv']['condition'],
                         {'def_type': 'WhereDef', 'id': 'analysis_start_date_before_end_date'})
        self.assertEqual(result['checks'][0]['cv']['value'], {'def_type': 'ActionDef', 'id': 'エラー情報生成'})
        self.assertEqual(result['errors'][0]['condition_id'], 'analysis_start_date_before_end_date')

    def test_original_fft_document_uses_same_gate(self):
        original = read_asset('fielddefs', 'samples/frb_fft_field_definition_sample_data_v0_1.json')
        result = run_registration({'target_view_def': original['view_def'], 'document': original})
        self.assertFalse(result['accepted'])
        self.assertEqual(result['checks'][0]['actual']['reason_code'], 'CROSS_FIELD_RELATION_REJECTED')

    def test_earlier_date_accepted(self):
        self.document.update(analysis_start_date='2026-07-20', analysis_end_date='2026-07-21')
        result = run_registration(self.request)
        self.assertTrue(result['accepted'])
        self.assertEqual(result['errors'], [])

    def test_equal_date_rejected(self):
        self.document['analysis_start_date'] = self.document['analysis_end_date']
        self.assertFalse(run_registration(self.request)['accepted'])

    def test_missing_and_invalid_dates(self):
        for invalid in [None, '', '2026-02-30']:
            with self.subTest(invalid=invalid):
                self.document['analysis_start_date'] = invalid
                self.assertFalse(run_registration(self.request)['accepted'])
        del self.document['analysis_start_date']
        self.assertFalse(run_registration(self.request)['accepted'])

    def test_wrong_target(self):
        self.document['document_type'] = 'other'
        with self.assertRaises(ValueError):
            run_registration(self.request)

    def test_unresolved_runtime_fails_closed(self):
        with self.assertRaises(ValueError):
            run_registration(self.request, service=lambda *_: {
                'resolution':{'status':'PARTIAL'}, 'actual':{'outcome':'UNRESOLVED'}})

    def test_unregistered_comparison_rejected(self):
        view = read_asset('defs', self.request['target_view_def'])
        checks = read_asset('fielddefs', view['cross_field_registration']['definition_ref'])
        row = deepcopy(checks['cross_field_constraints'][0])
        row['logos'] = '全画面項目.関連項目チェック.Compare(analysis_start_date,analysis_end_date)'
        with self.assertRaises(ValueError):
            compile_condition(row, read_asset('fielddefs', checks['logos_catalog_ref']),
                              read_asset('fielddefs', checks['field_definition_ref']))


if __name__ == '__main__':
    unittest.main()
