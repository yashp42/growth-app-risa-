import assert from 'node:assert/strict';
import test from 'node:test';
import { contractLineQuestion, invoiceQuestion, readInvoiceAging } from '../server/llm/financialRecords.ts';
import type { QueryablePool } from '../server/llm/tools.ts';

test('financial record requests distinguish signed lines, invoice evidence and uploaded data', () => {
  assert.equal(contractLineQuestion('List the signed contract lines for ED-2026-DEMO and reconcile them.'), true);
  assert.equal(contractLineQuestion('Which uploaded dataset contains a contract?'), false);
  assert.equal(invoiceQuestion('Find all sponsors with past due payments and draft follow-ups.'), true);
  assert.equal(invoiceQuestion('Which sponsors paid their 2025 invoices before the festival?'), true);
  assert.equal(invoiceQuestion('Which proposals are overdue?'), false);
});

test('invoice aging uses the scoped contract and stage history, preserving partial and uncertain balances', async () => {
  const calls: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const paidPartially = {
    contract_id: 'K1', invoice_id: 'I1', amount: '1234.56', received: '600.23', due_date: '2026-11-27',
    receipt_ids: ['R1','R2'], allocation_ids: ['A1','A2'], receipt_dates: ['2026-11-25','2026-11-28'],
    owner_name: 'Named Owner', owner_member_id: 'M1', owner_source_id: 'H1', schedule_item_id: 'PS1',
  };
  const pool = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (calls.length===1) return { rows: [{ contract_id:'K1', opportunity_id:'O1', sponsor_id:'S1', sponsor_name:'Fixture' }] };
      return { rows: [
        paidPartially,
        { ...paidPartially, invoice_id:'I2', received:0, due_date:'2026-11-28' },
        { ...paidPartially, invoice_id:'I3', due_date:null, owner_name:null, owner_member_id:null },
        { ...paidPartially, invoice_id:'I4', ambiguous_allocations:true },
      ] };
    },
  } as QueryablePool;
  const scope = { editionId:'ED-2026-DEMO', recordClass:'simulated', actorMemberId:'M1',
    profile:{ contractsScope:'all', receiptsScope:'all', redactFinancials:false } } as Parameters<typeof readInvoiceAging>[1];
  const rows = await readInvoiceAging(pool, scope, '2026-11-28');
  assert.deepEqual(calls[0].params, ['ED-2026-DEMO','simulated']);
  assert.deepEqual(calls[1].params, [['K1'],'simulated','2026-11-28']);
  assert.match(calls[1].sql, /SUM\(ra.amount\)/);
  assert.match(calls[1].sql, /ra.invoice_id=i.invoice_id/);
  assert.equal(rows?.[0].outstanding, 634.33);
  assert.deepEqual(rows?.[0].receipt_ids, ['R1','R2']);
  assert.equal(rows?.[0].owner_source_id, 'H1');
  assert.deepEqual(rows?.map(row=>row.overdue), [true,false,null,null]);
  assert.equal(rows?.[2].owner_member_id, null);
  assert.equal(rows?.[3].ambiguous, true);
  assert.equal(await readInvoiceAging(pool, { ...scope, profile:{ ...scope.profile, receiptsScope:'none' } }, '2026-11-28'), null);
  assert.equal(calls.length, 2);
});
