import { describe, expect, it } from 'vitest';
import { toTabSeparated } from './tableText';

describe('toTabSeparated', () => {
  it('keeps numbers raw, flattens text and neutralises spreadsheet formulas', () => {
    const text = toTabSeparated({
      truncated: false,
      columns: [
        { key: 'customer', label: 'Customer', format: 'text' },
        { key: 'value', label: 'Value', format: 'currency' },
      ],
      rows: [
        { customer: '=HYPERLINK("http://evil")', value: -1234.5 },
        { customer: 'A\tB\nC', value: null },
      ],
    });
    expect(text.split('\n')).toEqual(['Customer\tValue', `'=HYPERLINK("http://evil")\t-1234.5`, 'A B C\t']);
  });
});
