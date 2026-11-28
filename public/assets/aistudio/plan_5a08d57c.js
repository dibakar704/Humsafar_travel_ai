import {processPlan} from '../src/planner.js';
export default async function handler(req,res){
 const response=await processPlan(new Request('https://humsafar.local/api/plan',{method:req.method,body:['GET','HEAD'].includes(req.method)?undefined:typeof req.body==='string'?req.body:JSON.stringify(req.body??{})}),process.env);
 for(const [key,value] of response.headers)res.setHeader(key,value);
 res.status(response.status).send(await response.text());
}
