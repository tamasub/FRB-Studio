import unittest
from unittest.mock import Mock
from .run_console import run_command, definitions, parse, EXAMPLE


class ConsoleTests(unittest.TestCase):
    def test_projection_and_runtime_calls(self):
        result = run_command(EXAMPLE)
        self.assertEqual(result['columns'], ['タイトル', 'タグ'])
        self.assertEqual(result['rows'], [['FRB', ['FRB', 'ESP32']], ['AI協働', ['Python', 'FRB', 'FRB実験']], ['設計思想', ['FRB研究所']], ['空のタグ', []]])
        self.assertEqual(result['trace'][-1]['executor'], 'display_row')
        self.assertEqual(result['trace'][-1]['calls'], 4)
        self.assertEqual(result['trace'][2]['calls'], 1)

    def test_column_order_and_fullwidth(self):
        result = run_command('ブログ.Qiita.全記事.一覧表示（タグ，記事ID，タイトル）')
        self.assertEqual(result['rows'][0], [['FRB', 'ESP32'], '001', 'FRB'])

    def test_unknown_column(self):
        with self.assertRaises(ValueError):
            run_command('ブログ.Qiita.全記事.一覧表示(本文)')

    def test_update_is_rejected_before_source_call(self):
        source = Mock()
        for command in ('ブログ.Qiita.全記事.記事更新()', 'ブログ.Qiita.全記事.タグ.値置換(FRB → FRB研究所)', 'ブログ.Qiita.全記事.タグ.一覧表示(タイトル).記事更新'):
            with self.assertRaises(ValueError):
                run_command(command, source)
        source.assert_not_called()

    def test_empty_result(self):
        self.assertEqual(run_command(EXAMPLE, lambda *_: [])['rows'], [])

    def test_source_injection_and_no_body_leak(self):
        source = Mock(return_value=[{'id': 'a', 'title': '<script>', 'body': 'SECRET', 'tags': []}])
        result = run_command(EXAMPLE, source)
        self.assertEqual(result['rows'], [['<script>', []]])
        self.assertNotIn('SECRET', str(result))
        source.assert_called_once()


if __name__ == '__main__':
    unittest.main()
