import {daySummary} from '../features/daySummary';
import type {Account,Transaction,PersonEntry} from '../types/models';
import {calculateAccountBalance} from '../services/finance/FinanceService';
const today='2026-12-25';
const cash={id:'cash',opening_balance_minor:2100000} as Account;
const bank={id:'bank',opening_balance_minor:0} as Account;
const lunch={account_id:'cash',type:'EXPENSE',amount_minor:64250,occurred_on:today} as Transaction;
const salary={...lunch,account_id:'bank',type:'INCOME',amount_minor:250000} as Transaction;
test('Home excludes bank income from a cash-only summary',()=>{
  expect(daySummary([cash],[salary,lunch],[],today)).toMatchObject({opening:2100000,spent:64250,income:0});
  expect(daySummary([cash,bank],[salary,lunch],[],today).income).toBe(250000);
});
test('cash flow reconciles internal transfers, adjustments, split payments and settlements',()=>{
  const rows:Transaction[]=[salary,lunch,{...lunch,type:'TRANSFER',destination_account_id:'bank'},
    {...lunch,type:'ADJUSTMENT',amount_minor:-200},{...lunch,source:'SPLIT',cash_effect_minor:-90000},
    {...lunch,deleted_at:today},{...salary,occurred_on:'2026-12-24'}];
  const entries=[{account_id:'cash',occurred_on:today,type:'GIVEN',amount_minor:2000}] as PersonEntry[];
  for(const scope of [[bank],[cash],[bank,cash]]){
    const d=daySummary(scope,rows,entries,today);
    expect(d.opening+d.income-d.spent+d.adjustments+d.split+d.transfers+d.people).toBe(scope.reduce((n,a)=>n+calculateAccountBalance(a,rows,entries),0));
  }
});
