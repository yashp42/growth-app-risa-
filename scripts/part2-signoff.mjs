import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const base = 'https://sponsorship-growth-platform.onrender.com';
const scope = { edition_id: 'ED-2026-DEMO', record_class: 'simulated' };
const asOf = process.env.SIGNOFF_AS_OF ?? '2026-11-28';
const confirm = process.argv.includes('--confirm-demo-task');
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length);

const q=[
'For the 2025 edition, show total signed value, signed cash, signed in-kind value and actual cash received. Then show the equivalent figures for ED-2026-DEMO. Cite the underlying records and keep the editions separate.',
'Show all signed contract line items for ED-2026-DEMO. Calculate their total value separately for cash and in-kind. Compare these totals with M-02 and M-03. Explain any difference and identify whether the contract records represent the complete dataset.',
'For ED-2026-DEMO, identify all overdue sponsor invoices as of 2026-11-28. Show sponsor, invoice ID, due date, amount received, outstanding amount, overdue amount and responsible owner. Cite the underlying records.',
'Analyse the performance of all campaigns. Which campaign has the lowest proposal conversion rate? Show the numerator, denominator and conversion percentage. Also identify the biggest funnel bottleneck and explain what the data suggests.',
'Based on available sponsor research, recommend the five sponsors we should prioritise for Bengaluru. Rank them and explain the reasoning using expected cash potential, strategic fit, evidence strength, time to close and execution feasibility. Clearly distinguish research targets from active pipeline opportunities.',
'Compare the Base, Plan and Stretch scenarios. Show expected cash, signed value and P10, P50 and P90 outcomes. Explain the key assumptions and what would need to happen to move from Base to Plan and Stretch. Clearly distinguish modelled forecasts from actual collections.',
'Identify all sponsors with overdue payments as of today. Retrieve their responsible owners and prepare follow-up tasks with suggested actions and deadlines. Do not create or save tasks until I explicitly confirm.',
'Which sponsors paid their 2025 invoices before the festival, and on what dates were the receipts reconciled?'
];
let token;
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(55000),
  });
  return { status: response.status, data: await response.json() };
}
const must = async (...args) => {
  const result = await request(...args);
  assert.ok(result.status < 300, `${args[1] ?? 'GET'} ${args[0]}: HTTP ${result.status} ${result.data.code ?? ''} ${result.data.message ?? ''}`);
  return result.data;
};
const dates = { ...scope, as_of: asOf };
const ask = message => must('/api/ai/chat', 'POST', { ...dates, message });
const query = '?' + new URLSearchParams(dates);
const liveTasks = async (title) => {
  const search = new URLSearchParams({ ...dates, search: title });
  const payload = await must('/api/tasks?' + search);
  return (payload.tasks ?? payload.rows ?? []).filter(task => task.title === title && task.status !== 'cancelled' && task.status !== 'done');
};
const metricIds = ['M-01','M-02','M-03','M-04','M-07'];
const metric = (edition, recordClass, date) => must('/api/metrics/query', 'POST', {
  edition_id: edition, record_class: recordClass, as_of: date, metric_ids: metricIds,
});
const money = value => '₹' + Number(value).toLocaleString('en-IN');
const results = [];
const pending = new Set();
let savedTask;
try {
  assert.equal((await request('/api/health')).status, 200);
  token = (await must('/api/auth/demo', 'POST', {})).access_token;
  assert.ok(token);
  const invalidDate = await request('/api/ai/chat','POST', { ...dates, message:'Show overdue invoices as of 2026-02-30.' });
  assert.equal(invalidDate.status,400);
  const unknownEdition = await request('/api/ai/chat','POST', { ...dates, message:'Show signed contract lines for ED-2099-UNKNOWN.' });
  assert.equal(unknownEdition.status,404);
  const operational = await metric(scope.edition_id, scope.record_class, asOf);
  const historical = await metric('ED-2025', 'historical_synthetic', '2025-04-20');
  const toMap = payload => new Map((payload.results ?? payload.metrics).map(row=>[row.metric_id,row]));
  const metrics = toMap(operational);
  const history = toMap(historical);
  assert.equal(history.get('M-01').computable, false);
  for(const id of ['M-02','M-03','M-04'])assert.equal(history.get(id).computable, true);
  assert.equal(Number(metrics.get('M-03').value)-Number(metrics.get('M-01').value),Number(metrics.get('M-07').value));
  console.log('Dashboard metric endpoint', Object.fromEntries([...metrics].map(([id,row])=>[id,row.value])));
  console.log('Historical metric endpoint', Object.fromEntries([...history].map(([id,row])=>[id,row.value])));
  for (const [index, question] of q.entries()) {
    const id = index + 1;
    try {
      const data = await ask(question);
      for (const action of data.actions ?? []) pending.add(action.ai_action_id);
      const answer = String(data.answer ?? '');
      results.push({ id, answer, edition: data.edition_id, answerVerified: data.answer_check_passed, citations: data.citations, actions: data.actions });
      assert.equal(data.answer_check_passed, true);
      if (id === 1) {
        const currentAt = answer.indexOf('### ED-2026-DEMO');
        assert.ok(currentAt > 0);
        const previous = answer.slice(0,currentAt), current = answer.slice(currentAt);
        assert.match(previous,/ED-2025[\s\S]*Cash collected: Unavailable/i);
        for(const [key,row] of history)if(key!=='M-07'&&row.computable)assert.ok(previous.includes(money(row.value)));
        for(const [key,row] of metrics)if(key!=='M-07'&&row.computable)assert.ok(current.includes(money(row.value)));
        assert.match(previous,/Confirmed opportunity/);
        assert.match(current,/Allocated cash/);
      } else if (id === 2) {
        assert.match(answer,/All \d+ eligible signed lines/);
        assert.match(answer,/Contract line/);
        assert.match(answer,/M-02\] agrees/);
        assert.match(answer,/M-03\] agrees/);
      } else if (id === 3) {
        assert.match(answer,/Receipt dates/);
        assert.match(answer,/Owner \/ opportunity history/);
        assert.match(answer,/IV[\w-]+/);
      } else if (id === 4) {
        assert.match(answer,/Lowest observed timely-proposal conversion/);
        assert.match(answer,/Largest observed absolute leakage/);
        for(const key of ['M-17','M-18','M-19','M-13'])assert.ok(answer.includes(key));
      } else if (id === 5) {
        assert.match(answer,/Evidence strength/);
        assert.match(answer,/Time to close/);
        assert.match(answer,/\| 5 \|/);
        assert.match(answer,/In-kind or partner track/);
      } else if (id === 6) {
        for(const label of ['[SC-01]','[SC-02]','[SC-03]','P10','P50','P90','Modelled signed value','Recorded collected cash','introductions','premium inventory'])assert.ok(answer.includes(label),label);
      } else if (id === 7) {
        assert.match(answer,/Follow-up task drafts/);
        const actions = data.actions ?? [];
        assert.ok(actions.length,'Expected pending invoice follow-ups');
        const task = actions[0];
        assert.equal(task.action_type,'create_task');
        assert.equal(task.payload.linked_type,'invoice');
        assert.ok(task.payload.owner_member_id);
        assert.ok(task.payload.due_at);
        assert.equal((await liveTasks(task.payload.title)).length,0);
        if (confirm) {
          for(const proposal of actions.slice(1)){
            await must('/api/actions/'+proposal.ai_action_id+'/cancel','POST',{});
            pending.delete(proposal.ai_action_id);
            assert.equal((await request('/api/actions/'+proposal.ai_action_id+'/confirm','POST',{ payload_hash:proposal.payload_hash })).status,409);
            assert.equal((await liveTasks(proposal.payload.title)).length,0);
          }
          const before = await must('/api/version');
          const confirmation = await must('/api/actions/'+task.ai_action_id+'/confirm','POST',{ payload_hash: task.payload_hash });
          savedTask = confirmation.action.created_record_id;
          assert.ok(savedTask);
          assert.ok((await liveTasks(task.payload.title)).some(row=>row.task_id===savedTask));
          assert.ok(Number((await must('/api/version')).data_version)>Number(before.data_version));
          assert.equal((await request('/api/actions/'+task.ai_action_id+'/confirm','POST',{ payload_hash:task.payload_hash })).status,409);
          const repeated = await ask(question);
          for(const action of repeated.actions??[])pending.add(action.ai_action_id);
          const duplicate = repeated.actions?.find(action=>action.payload.linked_id===task.payload.linked_id);
          assert.ok(duplicate);
          assert.equal((await request('/api/actions/'+duplicate.ai_action_id+'/confirm','POST',{ payload_hash:duplicate.payload_hash })).status,409);
          assert.equal((await liveTasks(task.payload.title)).length,1);
          results.at(-1).confirmation = { taskId: savedTask, auditEventId: confirmation.audit_event_id, visibleInTasks:true, duplicatePrevented:true, versionAdvanced:true };
        }
      } else {
        assert.equal(data.edition_id,'ED-2025');
        assert.match(answer,/no invoice, payment schedule or receipt ledger/i);
        assert.match(answer,/cannot be established/i);
      }
      results.at(-1).verdict = id === 7 && !confirm ? 'Partial: approval and persistence not exercised' : 'Pass';
    } catch(error) {
      if(results.at(-1)?.id!==id)results.push({id});
      Object.assign(results.at(-1),{verdict:'Fail',error:String(error)});
      process.exitCode = 1;
    }
    const run = results.at(-1);
    console.log(`Test ${id}: ${run.verdict}${run.error?' · '+run.error:''}`);
  }
} finally {
  for(const id of pending){
    const result = await request('/api/actions/'+id+'/cancel','POST',{});
    assert.ok(result.status<300 || result.status===409, 'Failed to clean pending proposal '+id);
  }
  if (savedTask) {
    await must('/api/tasks/'+savedTask+query,'PATCH',{is_deleted:true});
    assert.equal((await liveTasks(results.find(row=>row.id===7).actions[0].payload.title)).length,0);
    console.log('Removed the acceptance-test task; its audit record remains.');
  }
  if (output) await writeFile(output,JSON.stringify(results,null,2));
}
