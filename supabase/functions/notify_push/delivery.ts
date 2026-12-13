export async function deliverBatch<T extends {id:string}>(input:{recipients:T[];delivered:string[];send:(recipient:T)=>Promise<unknown>;onSent:(ids:string[])=>Promise<void>;onExpired:(recipient:T)=>Promise<void>}) {
  const delivered=new Set(input.delivered);let expired=0;const failures:{id:string;status:number}[]=[];
  for(const recipient of input.recipients){
    if(delivered.has(recipient.id))continue;
    try {await input.send(recipient);delivered.add(recipient.id);await input.onSent([...delivered]);}
    catch(error){const status=Number((error as {statusCode?:number}).statusCode||0);
      if(status===404||status===410){await input.onExpired(recipient);expired++;}
      else failures.push({id:recipient.id,status});
    }
  }
  return {delivered:[...delivered],expired,failures};
}
