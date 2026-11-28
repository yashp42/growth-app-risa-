import { queryReceivablesContracts } from '../routes/readApi.ts';
import type { QueryablePool } from './tools.ts';

type ContractScope = Parameters<typeof queryReceivablesContracts>[1];
export function invoiceQuestion(q:string):boolean {
  return /\binvoices?\b/i.test(q) && /\b(?:overdue|past due|aging|receipts?|received|outstanding|due dates?|balances?)\b/i.test(q);
}

export async function readInvoiceAging(pool:QueryablePool,scope:ContractScope,asOf:string){
  if(scope.profile.redactFinancials||scope.profile.contractsScope==='none'||scope.profile.receiptsScope==='none')return null;
  const contracts=await queryReceivablesContracts(pool,scope);
  const receiptScopeClause=scope.profile.receiptsScope==='own'
    ? `AND EXISTS (SELECT 1 FROM public.ownership_assignment oa
          JOIN public.contract c ON c.contract_id=i.contract_id
          JOIN public.opportunity o ON o.opportunity_id=c.opportunity_id
          WHERE oa.subject_type='sponsor' AND oa.subject_id=o.sponsor_id AND oa.record_class=i.record_class
            AND oa.member_id=$4 AND oa.valid_to IS NULL AND NOT oa.is_deleted)` : '';
  const params=[contracts.map(c=>c.contract_id),scope.recordClass,asOf];
  if(receiptScopeClause)params.push(scope.actorMemberId);
  if(!contracts.length)return [];
  const byId=new Map(contracts.map(c=>[c.contract_id,c]));
  const {rows}=await pool.query<Record<string,unknown>>(
    `SELECT i.invoice_id,i.invoice_no,i.contract_id,i.amount,i.status,psi.due_date::text AS due_date,
            COALESCE(a.received,0) AS received,a.receipt_ids,a.allocation_ids,
            EXISTS (SELECT 1 FROM public.receipt_allocation ra JOIN public.receipt r ON r.receipt_id=ra.receipt_id
              WHERE ra.schedule_item_id=i.schedule_item_id AND ra.invoice_id IS NULL AND NOT ra.is_deleted
                AND NOT r.is_deleted AND r.reconciled AND ra.record_class=i.record_class AND r.record_class=i.record_class
                AND r.received_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
                AND r.reconciled_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS ambiguous_allocations
       FROM public.invoice i
       LEFT JOIN public.payment_schedule_item psi ON psi.schedule_item_id=i.schedule_item_id
         AND psi.contract_id=i.contract_id AND psi.record_class=i.record_class AND NOT psi.is_deleted
       LEFT JOIN LATERAL (
         SELECT SUM(ra.amount) AS received, array_agg(DISTINCT r.receipt_id) AS receipt_ids,
                array_agg(DISTINCT ra.allocation_id) AS allocation_ids
         FROM public.receipt_allocation ra
         JOIN public.receipt r ON r.receipt_id=ra.receipt_id AND r.record_class=i.record_class AND NOT r.is_deleted
         WHERE ra.invoice_id=i.invoice_id AND ra.record_class=i.record_class AND NOT ra.is_deleted
           AND r.reconciled AND r.received_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
           AND r.reconciled_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
       ) a ON true
      WHERE i.contract_id=ANY($1::text[]) AND i.record_class=$2 AND NOT i.is_deleted AND i.status<>'cancelled'
        AND i.issued_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      ${receiptScopeClause}
      ORDER BY psi.due_date NULLS LAST, i.invoice_id`,params);
  return rows.map(row=>{
    const contract=byId.get(String(row.contract_id))!;
    const outstanding=Math.max(0,Math.round((Number(row.amount)-Number(row.received))*100)/100);
    const due=typeof row.due_date==='string'?row.due_date:null;
    return {invoice_id:String(row.invoice_id),contract_id:String(row.contract_id),receipt_ids:row.receipt_ids,allocation_ids:row.allocation_ids,
      received:Number(row.received),outstanding,ambiguous:row.ambiguous_allocations===true,
      overdue:due&&row.ambiguous_allocations!==true?due<asOf&&outstanding>0:null,due_date:due,
      sponsor_id:contract.sponsor_id,sponsor_name:contract.sponsor_name,
      owner_member_id:contract.owner_member_id,owner_name:contract.owner_name,opportunity_id:contract.opportunity_id};
  });
}

export async function readSignedContributors(pool:QueryablePool,editionId:string,recordClass:string,asOf:string){
  return (await pool.query<Record<string,unknown>>(
    `WITH cutoff AS (SELECT (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata') AS e)
     SELECT o.opportunity_id,o.sponsor_id,s.display_name AS sponsor_name,c.contract_id,cl.contract_line_id,
            cl.consideration_type,cl.value
       FROM cutoff
       CROSS JOIN LATERAL metrics.opp_state($2,$1,cutoff.e) state
       JOIN public.opportunity o ON o.opportunity_id=state.opportunity_id
       JOIN public.sponsor s ON s.sponsor_id=o.sponsor_id
       JOIN public.contract c ON c.opportunity_id=o.opportunity_id AND c.status='active' AND c.valid_to IS NULL
         AND NOT c.is_deleted AND c.signed_at<cutoff.e
       JOIN public.contract_line cl ON cl.contract_id=c.contract_id AND NOT cl.is_deleted
      WHERE state.stage='partner_confirmed'
      ORDER BY s.display_name,c.contract_id,cl.contract_line_id LIMIT 51`,[editionId,recordClass,asOf])).rows;
}
