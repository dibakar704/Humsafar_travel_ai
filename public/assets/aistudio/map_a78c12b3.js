import {mapResponse} from '../src/planner.js';
export default function handler(req,res){const response=mapResponse(new Request(new URL(req.url,'https://humsafar.local')),process.env);if(response.status===302)return res.redirect(302,response.headers.get('location'));return res.status(400).send('Invalid map coordinates')}
