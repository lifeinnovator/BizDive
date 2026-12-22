import 'server-only';
import type { Firestore } from 'firebase-admin/firestore';
import { digest, fail, id } from './server-input';

// Each step deletes at most one payload document, after its exact replay rows
// and accounting references have been handled. The parent tombstone blocks
// concurrent writes; the persistent marker makes retries and restarts safe.
const groups = [
  // Process terminal runs first. If a later run needs reconciliation, its
  // input, selection and result records remain available for that work.
  ['ai_account_runs', 'runId'], ['ai_runs', 'runId'],
  ['ai_account_results', null], ['ai_results', null], ['ai_input_versions', null],
  ['ai_account_profile_copies', null], ['ai_account_selection_copies', 'selectionId'],
  ['ai_confirmation_receipts', 'receiptId'], ['ai_input_manifests', 'manifestId'],
] as const;
const actions = new Set(['account_reserve','account_release_before_dispatch','account_estimated_settlement']);
const mockActions = new Set(['release_before_dispatch','mock_reserve','mock_ceiling_settled']);

export function accountDeletionWorker(db:Firestore) {
  const ref=(name:string,key:string)=>db.collection(name).doc(key);
  async function marker(tx:FirebaseFirestore.Transaction,uid:string,cid:string) {
    const reference=ref('ai_deletion_requests',digest(['delete',id(cid)]));
    const value=(await tx.get(reference)).data();
    if(!value || value.schemaVersion!=='bd-ai-deletion-v1' || value.consultationId!==cid ||
      value.owner!==digest(['owner',uid,cid]) || typeof value.policyHash!=='string' || !/^[a-f0-9]{64}$/.test(value.policyHash) ||
      typeof value.requestId!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.requestId) || !Number.isSafeInteger(value.generation) || value.generation<1 ||
      !['accepted','cleaning','primary_removed'].includes(value.phase))return fail('RESOURCE_UNAVAILABLE',404);
    return {reference,value};
  }
  return {
    async status(uid:string,cid:string) {
      return db.runTransaction(async tx=>{
        const {value}=await marker(tx,uid,cid);
        if(value.phase==='primary_removed'){
          const parent=(await tx.get(ref('ai_consultations',cid))).data();
          if(parent){if(parent.ownerUid!==uid)return fail('DATA_UNAVAILABLE',503);return {deletionRequestId:value.requestId,phase:'cleaning'}}
          for(const [collection] of groups){
            const rows=await tx.get(db.collection(collection).where('consultationId','==',cid).limit(1));
            if(!rows.empty){if(rows.docs[0].data().ownerUid!==uid)return fail('DATA_UNAVAILABLE',503);return {deletionRequestId:value.requestId,phase:'cleaning'}}
          }
          const usage=await tx.get(db.collection('ai_usage_entries').where('consultationId','==',cid).limit(1));
          if(!usage.empty){if(usage.docs[0].data().ownerUid!==uid)return fail('DATA_UNAVAILABLE',503);return {deletionRequestId:value.requestId,phase:'cleaning'}}
          for(const field of ['consultationId','result.consultationId']){
            const rows=await tx.get(db.collection('ai_request_keys').where(field,'==',cid).limit(1));
            if(!rows.empty){if(rows.docs[0].data().ownerUid!==uid)return fail('DATA_UNAVAILABLE',503);return {deletionRequestId:value.requestId,phase:'cleaning'}}
          }
        }
        return {deletionRequestId:value.requestId,phase:value.phase};
      });
    },
    async step(uid:string,cid:string) {
      return db.runTransaction(async tx=>{
        const ledger=await marker(tx,uid,cid),current=ledger.value;
        const parentRef=ref('ai_consultations',cid),parent=(await tx.get(parentRef)).data();
        if((current.phase!=='primary_removed' && (!parent || parent.lifecycle!=='deleting' ||
          parent.deletionRequestId!==current.requestId || parent.deletionGeneration!==current.generation || parent.revision!==current.generation)) ||
          (parent && (parent.ownerUid!==uid || parent.schemaVersion!=='bd-ai-record-v1')))
          return fail('RESOURCE_UNAVAILABLE',404);
        for(const [collection,link] of groups){
          const query=db.collection(collection).where('consultationId','==',cid).limit(1);
          const snapshot=await tx.get(query);
          if(snapshot.empty)continue;
          const document=snapshot.docs[0],row=document.data();
          if(row.ownerUid!==uid || row.consultationId!==cid || row.schemaVersion!=='bd-ai-record-v1')return fail('DATA_UNAVAILABLE',503);
          if(collection==='ai_account_runs' && (!['succeeded','cancelled'].includes(row.status) || row.activeReservation!==false))return fail('DELETION_PENDING',409);
          if(collection==='ai_runs' && (!['succeeded','cancelled'].includes(row.status) || row.activeReservation!==false))return fail('DELETION_PENDING',409);
          if(link){
            const keys=await tx.get(db.collection('ai_request_keys').where(`result.${link}`,'==',document.id).limit(20));
            if(!keys.empty){
              if(keys.docs.some(item=>item.data().ownerUid!==uid))return fail('DATA_UNAVAILABLE',503);
              for(const item of keys.docs)tx.delete(item.ref);
              if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
              return {deletionRequestId:current.requestId,phase:'cleaning'};
            }
          }
          if(collection==='ai_account_runs'){
            const entries=await tx.get(db.collection('ai_usage_entries').where('runId','==',document.id).limit(20));
            if(!entries.empty){
              for(const item of entries.docs){
                const usage=item.data();
                if(usage.ownerUid!==uid || !actions.has(usage.action) || !Number.isSafeInteger(usage.micros) || usage.micros<0 ||
                  typeof usage.month!=='string' || !/^\d{4}-\d{2}$/.test(usage.month) || !Number.isFinite(usage.recordedAt))return fail('DATA_UNAVAILABLE',503);
              }
              for(const item of entries.docs){
                const usage=item.data();
                tx.set(item.ref,{schemaVersion:'bd-ai-accounting-v1',action:usage.action,micros:usage.micros,month:usage.month,
                  ...(usage.actualChargeConfirmed===false ? {actualChargeConfirmed:false} : {})});
              }
              if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
              return {deletionRequestId:current.requestId,phase:'cleaning'};
            }
            if(row.attemptScope!==undefined){
              if(typeof row.attemptScope!=='string' || !/^[a-z0-9-]{1,80}$/.test(row.attemptScope) || typeof row.inputHash!=='string' || !/^[a-f0-9]{64}$/.test(row.inputHash))return fail('DATA_UNAVAILABLE',503);
              const inputRef=ref('ai_usage_buckets',digest(['account-input-attempt-v1',row.attemptScope,row.inputHash]));
              const attempt=(await tx.get(inputRef)).data();
              if(attempt?.runId===document.id){
                if(attempt.state==='released')tx.delete(inputRef);
                else if(attempt.state==='reserved')tx.set(inputRef,{state:'consumed'});
                else return fail('DATA_UNAVAILABLE',503);
              }
            }
          }
          if(collection==='ai_runs'){
            if(row.mode!=='mock' || row.providerEnabled!==false || row.settlement!=='not_billable')return fail('DATA_UNAVAILABLE',503);
            const entries=await tx.get(db.collection('ai_usage_entries').where('runId','==',document.id).limit(20));
            if(!entries.empty){
              if(entries.docs.some(item=>item.data().ownerUid!==uid || !mockActions.has(item.data().action)))return fail('DATA_UNAVAILABLE',503);
              for(const item of entries.docs)tx.delete(item.ref);
              if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
              return {deletionRequestId:current.requestId,phase:'cleaning'};
            }
          }
          tx.delete(document.ref);
          if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
          return {deletionRequestId:current.requestId,phase:'cleaning'};
        }
        // An orphaned ledger entry cannot be reconciled safely without its run.
        // Do not declare completion or erase accounting in that case.
        const orphanUsage=await tx.get(db.collection('ai_usage_entries').where('consultationId','==',cid).limit(1));
        if(!orphanUsage.empty){
          if(orphanUsage.docs[0].data().ownerUid!==uid)return fail('DATA_UNAVAILABLE',503);
          return fail('DELETION_PENDING',409);
        }
        const keys=await tx.get(db.collection('ai_request_keys').where('result.consultationId','==',cid).limit(20));
        if(!keys.empty){
          if(keys.docs.some(item=>item.data().ownerUid!==uid))return fail('DATA_UNAVAILABLE',503);
          for(const item of keys.docs)tx.delete(item.ref);
          if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
          return {deletionRequestId:current.requestId,phase:'cleaning'};
        }
        const currentKeys=await tx.get(db.collection('ai_request_keys').where('consultationId','==',cid).limit(20));
        if(!currentKeys.empty){
          if(currentKeys.docs.some(item=>item.data().ownerUid!==uid))return fail('DATA_UNAVAILABLE',503);
          for(const item of currentKeys.docs)tx.delete(item.ref);
          if(current.phase==='accepted')tx.update(ledger.reference,{phase:'cleaning'});
          return {deletionRequestId:current.requestId,phase:'cleaning'};
        }
        if(parent)tx.delete(parentRef);
        if(current.phase!=='primary_removed')tx.update(ledger.reference,{phase:'primary_removed'});
        return {deletionRequestId:current.requestId,phase:'primary_removed'};
      });
    },
  };
}
