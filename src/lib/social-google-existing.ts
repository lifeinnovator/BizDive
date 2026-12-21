import 'server-only';

type GoogleUser = {uid:string;disabled:boolean;providerData:Array<{providerId:string;uid:string}>};

// Call only with a subject obtained from the verified Google server exchange.
// No email lookup, account creation or linking is performed here.
export async function existingGoogleUid(subject:string,lookup:(provider:string,uid:string)=>Promise<GoogleUser>) {
  if(typeof subject!=='string'||!subject||subject.length>255||subject.trim()!==subject||/[\u0000-\u0020\u007f]/.test(subject))throw Error('DENIED');
  const user=await lookup('google.com',subject);
  if(!user||user.disabled!==false||typeof user.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(user.uid)||
    !Array.isArray(user.providerData)||!user.providerData.some(item=>item.providerId==='google.com'&&item.uid===subject))throw Error('DENIED');
  return user.uid;
}
