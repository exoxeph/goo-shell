import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {parse, cards, ensure, newCard, insert, complete} from '../board/model.js';
import {valid, aliases, describe, identify, identity, detailLines, addComment, assign, working, setWorking, timestamp,
    setDue, validDay, validTime, detailsText} from './model.js';
import {date, find, move, store} from './files.mjs';
import {currentBoard} from './repos.mjs';

const str = {type:'string', minLength:1};
const fields = {title:str, details:{type:'string'}, tags:{type:'array',items:str},
    due:{type:['string','null'], description:'Due date, YYYY-MM-DD'},
    time:{type:['string','null'], description:'Due time, 24-hour HH:MM, local. Needs a due date.'}, assignee:{type:['string','null']}};
const object = (properties,required=Object.keys(properties)) => ({type:'object',properties,required,additionalProperties:false});
const address = {board:str,id:str};
const task = {column:str,...fields};
const schema = (name,description,props={},required) => ({name,description,inputSchema:object(props,required)});
export const tools = [
    schema('dashboard_overview','Call first for “check my dashboard”. See board counts, work in progress, owners and today’s note.'),
    schema('list_boards','Find board names, aliases and counts before choosing a destination.'),
    schema('read_board','Inspect one board for stable card IDs, instructions, work state and comments before editing.',{board:str}),
    schema('current_board','Resolve the board for the current VS Code project. Pass an absolute cwd to disambiguate.',{cwd:str},[]),
    schema('add_card','Create one task. Put goals, steps, acceptance criteria and relevant files in details.',{board:str,...task},['board','column','title']),
    schema('add_cards','Break notes or a plan into tasks on one board in a single edit. Give each card a column, title and actionable details.',
        {board:str,cards:{type:'array',minItems:1,items:object(task,['column','title'])}}),
    schema('update_card','Change only specified card fields. Use null to remove a due date, time or assignee.',{...address,fields:{...object(fields,[]),minProperties:1}}),
    schema('move_card','Move a card to a named column. To explain why, follow with comment_card.',{...address,column:str}),
    schema('start_work','When you take a task, move it to Doing and show who is working. Use Claude Code, Codex or your display name.',
        {...address,agent:str,note:str},['board','id','agent']),
    schema('heartbeat','Refresh an active task during long work so it does not look stale after 30 minutes.',address),
    schema('finish_work','Finish your work with a summary comment and clear the working marker. Defaults to Done.',
        {...address,summary:str,column:{type:'string',enum:['Done','Review']}},['board','id','summary']),
    schema('comment_card','Post a question, progress update or reason for a decision under the card.',{...address,text:str,author:str}),
    schema('search_notes','Find relative Markdown paths containing words from a topic or filename.',{query:str}),
    schema('read_note','Read a relative Markdown path, including an ordinary playbooks/*.md note.',{path:str}),
    schema('append_note','Append text exactly as provided to a relative Markdown path.',{path:str,text:str}),
    schema('create_note','Create a new Markdown note without overwriting an existing one.',{path:str,text:{type:'string'}}),
    schema('attach_picture','Show a picture (screenshot, render, photo) inside a card or a note: it is copied into the notes folder and displayed there. Give the file’s full path and either board and id, or a note path.',
        {file:str,board:str,id:str,path:str},['file']),
    schema('today','Read today’s daily note and capture inbox.'),
];

function check(ok,message) { if (!ok) throw Error(message); }
function validate(spec,v) {
    if (v===null && Array.isArray(spec.type) && spec.type.includes('null')) return;
    if (spec.type==='object') {
        check(v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).length >= (spec.minProperties||0),'Expected object');
        for (const k of spec.required) check(Object.hasOwn(v,k),'Missing '+k);
        for (const [k,x] of Object.entries(v)) {
            check(Object.hasOwn(spec.properties,k),'Unexpected field '+k);
            validate(spec.properties[k],x);
        }
    } else if (spec.type==='array') {
        check(Array.isArray(v) && v.length >= (spec.minItems||0),'Invalid list');
        v.forEach(x=>validate(spec.items,x));
    } else {
        check(typeof v==='string' && !v.includes('\0') && (!spec.minLength || v.trim()) &&
            (!spec.enum || spec.enum.includes(v)),'Invalid text or choice');
    }
}
function line(value) {
    check(!/[\r\n]/.test(value),'Expected a single line');
    return value.trim();
}
function person(value) {
    check(!/[\[\]()·]/.test(value) && value.length<=80,'Invalid author');
    return line(value);
}
function edit(card,patch) {
    const old=describe(card);
    const task={...old,...patch};
    if (patch.title!==undefined || patch.tags!==undefined || patch.due!==undefined || patch.time!==undefined) {
        const title=line(task.title);
        check(!/@working\(|<!--|@assigned\(/i.test(title),'Reserved title marker');
        const tags=task.tags.map(t=>t.replace(/^#/,''));
        check(tags.every(t=>/^[\p{L}\p{N}_-]+$/u.test(t)),'Invalid tag');
        if (task.due!==null) check(validDay(task.due),'Use YYYY-MM-DD');
        // removing the date removes its time with it
        const time=patch.due===null && patch.time===undefined ? null : task.time ?? null;
        if (time!==null) check(validTime(time) && task.due!==null,'Use HH:MM with a due date');
        const stamp=card.text.match(/ <!-- done: [\d-]+ -->$/)?.[0] || '';
        card.text=setDue([title,...tags.map(t=>'#'+t)].join(' '),task.due,time)+stamp;
        if (old.assignee) assign(card,old.assignee);
        if (old.working) setWorking(card,old.working.agent,old.working.updated,old.working.since);
    }
    if (patch.assignee!==undefined) assign(card,patch.assignee && person(patch.assignee));
    if (patch.details!==undefined)
        card.details=detailLines(card.details,patch.details);
}

export function service(root) {
    const db=store(root);
    function names() {
        if (!fs.existsSync(db.file('boards'))) return [];
        return fs.readdirSync(db.file('boards'),{withFileTypes:true})
            .filter(f=>f.isFile() && f.name.endsWith('.md') && valid(f.name.slice(0,-3)))
            .map(f=>f.name.slice(0,-3));
    }
    function info(name, model) {
        return {name, aliases:aliases(model.prefix.join('\n'))};
    }
    function load(name) {
        return parse(db.read('boards/'+name+'.md'));
    }
    function directory() {
        return names().map(name=>info(name,load(name)));
    }
    function snapshot(name, model) {
        const columns=model.columns.map(c=>({name:c.name,count:cards(c).length,limit:isFinite(c.limit)?c.limit:null}));
        return {board:name,aliases:info(name,model).aliases,columns,
            cards:model.columns.flatMap(c=>cards(c).map(card=>describe(card,c.name)))};
    }
    function readBoard(name, model=load(name)) {
        // Only first use of a legacy card needs to persist an ID.
        if (model.columns.some(col=>cards(col).some(c=>!identity(c))))
            return db.board(name,locked=>snapshot(name,locked));
        return snapshot(name,model);
    }
    return function call(name,a,client,roots) {
        const spec=tools.find(t=>t.name===name);
        check(spec,'Unknown tool');
        validate(spec.inputSchema,a);
        const daily=()=>db.read('daily/'+date()+'.md','');
        if (name==='today') return {today:daily(),inbox:db.read('inbox.md','')};
        if (name==='current_board') return currentBoard(directory(),a.cwd,roots);
        if (name==='list_boards' || name==='dashboard_overview') {
            const inProgress=[];
            const boards=names().map(board=>{
                const model=load(board);
                const counts=Object.fromEntries(model.columns.map(c=>[c.name,cards(c).length]));
                const count=model.columns.reduce((n,c)=>n+cards(c).length,0);
                if (name==='dashboard_overview' && model.columns.some(c=>
                    cards(c).some(card=>c.name==='Doing' || card.status==='/' || working(card)))) {
                    for (const card of readBoard(board,model).cards)
                        if (card.working || card.column==='Doing' || card.status==='/')
                            inProgress.push({board,...card});
                }
                return {...info(board,model),count,counts};
            });
            return name==='list_boards'?boards:{boards,inProgress,today:daily()};
        }
        if (name==='search_notes') {
            const found=[];
            function visit(prefix) {
                const folder=prefix ? db.file(prefix.slice(0,-1)) : fs.realpathSync(root);
                for (const f of fs.readdirSync(folder,{withFileTypes:true})) {
                    if (f.name.startsWith('.') || f.name==='boards') continue;
                    const key=prefix+f.name;
                    if (f.isDirectory()) visit(key+'/');
                    if (f.isFile() && key.endsWith('.md') && (key+'\n'+db.read(key)).toLowerCase().includes(a.query.toLowerCase()))
                        found.push(key);
                }
            }
            visit('');
            return found;
        }
        if (name==='attach_picture') {
            const note=a.path && !a.board && !a.id;
            check(note || !a.path && a.board && a.id,'Give either a card (board and id) or a note path');
            if (note) {
                check(a.path.endsWith('.md') && a.path.split('/').every(s=>s && !s.startsWith('.') && s!=='boards'),'Invalid note path');
                const old=db.read(a.path);
                const picture=db.attach(a.file);
                const up=a.path.startsWith('notes/') ? '../'.repeat(a.path.split('/').length-2)+'attachments/'
                    : '../'.repeat(a.path.split('/').length-1)+'notes/attachments/';
                db.write(a.path,old.replace(/\n*$/,old?'\n\n':'')+`![picture](${up}${picture})\n`,old);
                return {path:a.path,picture:'notes/attachments/'+picture};
            }
            check(valid(a.board) && names().includes(a.board),'Unknown board');
            let shown;
            const card=db.board(a.board,b=>{
                const entry=find(b,a.id);
                shown=db.attach(a.file);
                const text=detailsText(entry.card.details).replace(/\n+$/,'');
                entry.card.details=detailLines(entry.card.details,(text?text+'\n\n':'')+`![picture](../notes/attachments/${shown})`);
                return describe(entry.card,entry.col.name);
            });
            db.activity(a.board,{key:randomUUID(),author:client,action:'added a picture',tool:name,ids:[card.id]});
            return card;
        }
        if (a.path) {
            check(a.path.endsWith('.md') && a.path.split('/').every(s=>s && !s.startsWith('.') && s!=='boards'),'Invalid note path');
            if (name==='read_note') return db.read(a.path);
            const old=db.read(a.path,'');
            if (name==='create_note') check(!fs.existsSync(db.file(a.path)),'Already exists');
            db.write(a.path,old+a.text,old);
            return {path:a.path};
        }
        check(valid(a.board),'Invalid board');
        const choices=names().includes(a.board) ? [{name:a.board}] : directory().filter(b=>[b.name,...b.aliases].some(s=>s.toLowerCase()===a.board.toLowerCase()));
        check(choices.length<=1,'Ambiguous board');
        const board=choices[0]?.name ?? a.board;
        const adding=['add_card','add_cards'].includes(name);
        check(choices.length || adding,'Unknown board');
        if (name==='read_board') return readBoard(board);
        let author=client;
        let action;
        const result=db.board(board,b=>{
            if (adding) {
                const added=(a.cards ?? [a]).map(t=>{
                    const card=identify(newCard(''),randomUUID);
                    edit(card,t);
                    const column=line(t.column);
                    if (column==='Done') complete(card,true,date());
                    if (column==='Doing') card.status='/';
                    insert(ensure(b,column),card);
                    return describe(card,column);
                });
                action='added '+added.length+(added.length===1?' card':' cards');
                return a.cards?added:added[0];
            }
            const entry=find(b,a.id);
            const c=entry.card;
            const w=working(c);
            switch(name) {
            case 'update_card':
                edit(c,a.fields);
                action='updated '+Object.keys(a.fields).join(', ');
                break;
            case 'move_card':
                move(b,entry,line(a.column));
                action='moved to '+entry.col.name;
                break;
            case 'start_work':
                author=person(a.agent);
                check(!w || w.agent===author || w.stale,'Already held by '+w?.agent);
                move(b,entry,'Doing');
                setWorking(c,author);
                if (a.note) addComment(c,author,a.note);
                action='started work';
                break;
            case 'heartbeat':
                check(w,'Card is not active');
                author=w.agent;
                setWorking(c,author,timestamp(),w.since);
                action='updated progress';
                break;
            case 'finish_work':
                author=w?.agent || client;
                move(b,entry,a.column || 'Done');
                addComment(c,author,a.summary);
                action='finished in '+entry.col.name;
                break;
            case 'comment_card':
                author=person(a.author);
                addComment(c,author,a.text);
                action='commented';
                break;
            }
            return describe(c,entry.col.name);
        });
        const changes=Array.isArray(result)?result:[result];
        const key=randomUUID();
        db.activity(board,{key,author,action,tool:name,ids:changes.map(c=>c.id)});
        if (process.env.DBUS_SESSION_BUS_ADDRESS && ['start_work','finish_work','add_cards'].includes(name)) {
            try {
                execFileSync('gdbus',['emit','--session','--object-path','/org/gnome/Deskwidgets',
                    '--signal','org.gnome.Deskwidgets.Activity',JSON.stringify(board),JSON.stringify(key)],
                    {stdio:'ignore',timeout:1000});
            } catch { /* The open dashboard also watches the activity directory. */ }
        }
        return result;
    };
}
