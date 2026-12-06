import { describe, expect, it } from 'vitest';
import { validateRechargeAmount } from './AddMoneyDialog';

describe('validateRechargeAmount', () => {
  it('accepts rupees with up to two decimals between ₹10 and ₹1,00,000', () => {
    expect(validateRechargeAmount('10')).toBeNull();
    expect(validateRechargeAmount('499.50')).toBeNull();
    expect(validateRechargeAmount('100000')).toBeNull();
  });
  it('refuses anything else', () => {
    for (const v of ['', 'abc', '9.99', '100000.01', '-50', '1.234', '1e3']) expect(validateRechargeAmount(v)).not.toBeNull();
  });
});
