import { queryReceivablesContracts } from '../routes/readApi.ts';
import type { QueryablePool } from './tools.ts';

type ContractScope = Parameters<typeof queryReceivablesContracts>[1];
export function invoiceQuestion(q:string):boolean {
  return (/\binvoices?\b/i.test(q) && /\b(?:overdue|past due|aging|receipts?|received|paid|payments?|outstanding|due dates?|balances?)\b/i.test(q)) ||
    /\b(?:overdue|past due|late)\b.{0,35}\bpayments?\b|\bpayments?\b.{0,35}\b(?:overdue|past due)\b/i.test(q);
}

export function contractLineQuestion(question: string): boolean {
  return /\bcontract[- ]line(?:[- ]items?)?s?\b/i.test(question) &&
    /\b(?:signed|list|show|retrieve|trace|underlying|reconcile)\b/i.test(question);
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
            psi.schedule_item_id, COALESCE(a.received,0) AS received,a.receipt_ids,a.receipt_dates,a.allocation_ids,
            owner.history_id AS owner_source_id,owner.owner_member_id,member.full_name AS owner_name,
            EXISTS (SELECT 1 FROM public.receipt_allocation ra JOIN public.receipt r ON r.receipt_id=ra.receipt_id
              WHERE ra.schedule_item_id=i.schedule_item_id AND ra.invoice_id IS NULL AND NOT ra.is_deleted
                AND NOT r.is_deleted AND r.reconciled AND ra.record_class=i.record_class AND r.record_class=i.record_class
                AND r.received_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
                AND r.reconciled_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS ambiguous_allocations
       FROM public.invoice i
       JOIN public.contract c ON c.contract_id=i.contract_id AND c.record_class=i.record_class
       LEFT JOIN LATERAL (
         SELECT sv.history_id,sv.owner_member_id FROM public.opportunity_stage_version sv
         WHERE sv.opportunity_id=c.opportunity_id AND NOT sv.is_deleted AND sv.record_class=i.record_class
           AND sv.valid_from < metrics.eod($3::date)
         ORDER BY sv.valid_from DESC,sv.history_id DESC LIMIT 1
       ) owner ON true
       LEFT JOIN public.team_member member ON member.member_id=owner.owner_member_id AND NOT member.is_deleted
       LEFT JOIN public.payment_schedule_item psi ON psi.schedule_item_id=i.schedule_item_id
         AND psi.contract_id=i.contract_id AND psi.record_class=i.record_class AND NOT psi.is_deleted
       LEFT JOIN LATERAL (
         SELECT SUM(ra.amount) AS received, array_agg(DISTINCT r.receipt_id) AS receipt_ids,
                array_agg(DISTINCT (r.received_at AT TIME ZONE 'Asia/Kolkata')::date::text) AS receipt_dates,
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
      amount:Number(row.amount),receipt_dates:row.receipt_dates,schedule_item_id:row.schedule_item_id,owner_source_id:row.owner_source_id,
      received:Number(row.received),outstanding,ambiguous:row.ambiguous_allocations===true,
      overdue:due&&row.ambiguous_allocations!==true?due<asOf&&outstanding>0:null,due_date:due,
      sponsor_id:contract.sponsor_id,sponsor_name:contract.sponsor_name,
      owner_member_id:typeof row.owner_member_id==='string'?row.owner_member_id:null,
      owner_name:typeof row.owner_name==='string'?row.owner_name:null,opportunity_id:contract.opportunity_id};
  });
}

export async function readSignedContributors(pool:QueryablePool,editionId:string,recordClass:string,asOf:string){
  return (await pool.query<Record<string,unknown>>(
    `WITH cutoff AS (SELECT (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata') AS e)
     SELECT o.opportunity_id,o.sponsor_id,s.display_name AS sponsor_name,c.contract_id,cl.contract_line_id,
            cl.consideration_type,cl.value, count(*) OVER () AS row_count,
            sum(cl.value) OVER () AS line_total,
            coalesce(sum(cl.value) FILTER (WHERE cl.consideration_type='cash') OVER (),0) AS cash_total,
            coalesce(sum(cl.value) FILTER (WHERE cl.consideration_type='in_kind') OVER (),0) AS in_kind_total
       FROM cutoff
       CROSS JOIN LATERAL metrics.opp_state($2,$1,cutoff.e) state
       JOIN public.opportunity o ON o.opportunity_id=state.opportunity_id
       JOIN public.sponsor s ON s.sponsor_id=o.sponsor_id
       JOIN public.contract c ON c.opportunity_id=o.opportunity_id AND c.status='active' AND c.valid_to IS NULL
         AND NOT c.is_deleted AND c.signed_at<cutoff.e
       JOIN public.contract_line cl ON cl.contract_id=c.contract_id AND NOT cl.is_deleted
      WHERE state.stage='partner_confirmed'
      ORDER BY s.display_name,c.contract_id,cl.contract_line_id LIMIT 100`,[editionId,recordClass,asOf])).rows;
}

export async function readHistoricalSignedContributors(pool:QueryablePool, asOf:string) {
  return (await pool.query<Record<string,unknown>>(
    `SELECT state.opportunity_id,s.display_name AS sponsor_name,state.support_type,state.confirmed_value,count(*) OVER () AS row_count
       FROM metrics.opp_state('historical_synthetic','ED-2025',metrics.eod($1::date)) state
       JOIN public.opportunity o USING (opportunity_id)
       JOIN public.sponsor s ON s.sponsor_id=o.sponsor_id
      WHERE state.stage='partner_confirmed' ORDER BY state.opportunity_id LIMIT 100`,[asOf])).rows;
}

export async function readCollectedContributors(pool:QueryablePool, editionId:string, recordClass:string, asOf:string) {
  return (await pool.query<Record<string,unknown>>(
    `SELECT ra.allocation_id,r.receipt_id,ra.amount,c.contract_id,
            (r.received_at AT TIME ZONE 'Asia/Kolkata')::date::text AS received_date,
            count(*) OVER () AS row_count, sum(ra.amount) OVER () AS total
       FROM public.receipt_allocation ra
       JOIN public.receipt r ON r.receipt_id=ra.receipt_id AND NOT r.is_deleted AND r.reconciled
       LEFT JOIN public.payment_schedule_item psi ON psi.schedule_item_id=ra.schedule_item_id
       LEFT JOIN public.invoice i ON i.invoice_id=ra.invoice_id
       JOIN public.contract c ON c.contract_id=coalesce(psi.contract_id,i.contract_id)
       JOIN public.opportunity o ON o.opportunity_id=c.opportunity_id
      WHERE NOT ra.is_deleted AND ra.record_class=$2 AND o.edition_id=$1
        AND r.received_at < least(metrics.edition_start($2,$1),metrics.eod($3::date))
        AND r.reconciled_at < metrics.eod($3::date)
      ORDER BY ra.allocation_id LIMIT 100`,[editionId,recordClass,asOf])).rows;
}
