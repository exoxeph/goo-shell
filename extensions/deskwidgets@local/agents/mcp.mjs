import readline from 'node:readline';
import {tools, service} from './tools.mjs';

const call = service(process.argv[2]);
const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
let client = 'MCP', roots = [], supportsRoots = false, request = 0;
const send = body => console.log(JSON.stringify({jsonrpc:'2.0',...body}));
function refreshRoots() {
    if (supportsRoots) send({id:'notes-roots-'+(++request),method:'roots/list',params:{}});
}
for await (const line of readline.createInterface({input:process.stdin})) {
    let msg;
    try { msg=JSON.parse(line); }
    catch { send({id:null,error:{code:-32700,message:'Parse error'}}); continue; }
    if (!msg || msg.jsonrpc!=='2.0') {
        send({id:msg?.id ?? null,error:{code:-32600,message:'Invalid request'}});
        continue;
    }
    const {id,method,params:p={}}=msg;
    if (!method) {
        if (id==='notes-roots-'+request && Array.isArray(msg.result?.roots)) roots=msg.result.roots;
        continue;
    }
    if (id===undefined) {
        if (method==='notifications/initialized' || method==='notifications/roots/list_changed') refreshRoots();
        continue;
    }
    const reply = result => send({id,result});
    try {
        switch (method) {
        case 'initialize': {
            const name=String(p.clientInfo?.name || 'MCP').replace(/[\r\n\[\]·]/g,' ').slice(0,80);
            client=/claude/i.test(name)?'Claude Code':/codex/i.test(name)?'Codex':name;
            supportsRoots=!!p.capabilities?.roots;
            reply({protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],
                capabilities:{tools:{listChanged:false}},serverInfo:{name:'notes',version:'2.0.0'},
                instructions:'When asked to check the dashboard, call dashboard_overview first. Resolve the project with current_board, then read_board for IDs.'});
            break;
        }
        case 'ping': reply({}); break;
        case 'tools/list': reply({tools}); break;
        case 'tools/call': {
            const data=call(p.name,p.arguments ?? {},client,roots);
            reply({content:[{type:'text',text:typeof data==='string'?data:JSON.stringify(data)}]});
            break;
        }
        default: send({id,error:{code:-32601,message:'Method not found'}});
        }
    } catch (error) {
        reply({isError:true,content:[{type:'text',text:error.message}]});
    }
}
