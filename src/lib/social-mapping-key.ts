import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Server-only marker. Provisioning or replacing it is deliberately not exposed
// as an application operation; a missing marker must fail closed.
export function socialMappingKeyProof(projectId:string,key:string) {
  if(!projectId||!/^[A-Za-z0-9_-]{43,128}$/.test(key))throw Error('DISABLED');
  return createHmac('sha256',key).update(JSON.stringify(['bd-social-mapping-key-v1',projectId])).digest('hex');
}
export async function verifySocialMappingKey(db:FirebaseFirestore.Firestore,projectId:string,key:string) {
  const expected=socialMappingKeyProof(projectId,key);
  const value=(await db.collection('bd_social_configuration').doc('mapping-key-v1').get()).data();
  if(!value||value.schema!=='bd-social-mapping-key-v1'||value.projectId!==projectId||typeof value.proof!=='string'||!/^[a-f0-9]{64}$/.test(value.proof)||
    !timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(value.proof,'hex')))throw Error('DISABLED');
}
