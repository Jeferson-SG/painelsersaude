/* db_painel.js — persistência local com localStorage */
(function(global){
  const DBKEY = 'ssa_db_v1';
  const keys = {
    calls: 'ssa_calls_queue',
    current: 'ssa_current_call',
    session: 'ssa_session_user',
    lastReset: 'ssa_last_reset'
  };

  const enums = {
    especialidades: [
      'Angiologia','Cardiologia','Clínica Médica','Dermatologia','Endocrinologia','Gastroenterologia','Ginecologia e Obstetrícia',
      'Neurologia','Ortopedia e Traumatologia','Pneumologia','Proctologia','Urologia','Psicologia','Psiquiatria',
      'Fonoaudiologia','Oftalmologia','Exame Cardiológico','Exame Laboratorial','Exame de Imagem','Fisioterapia','Pediatria','Nutrição'
    ],
    setores: [
      'Recepção (Guichê 01)','Recepção (Guichê 02)','Recepção (Guichê 03)',
      'Consultório 01','Consultório 02','Consultório 03','Consultório 04','Consultório 05','Consultório 06','Consultório 07','Consultório 08','Consultório 09','Laboratório'
    ],
    funcoes: [
      'Médico','Auxiliar de Enfermagem','Técnica de Enfermagem','Técnica de Laboratório','Recepcionista','Administrador'
    ]
  };

  function load(){
    try{ return JSON.parse(localStorage.getItem(DBKEY)) || {}; }catch(_){ return {}; }
  }
  function save(obj){ localStorage.setItem(DBKEY, JSON.stringify(obj)); }

  function uid(prefix='id'){ return prefix+'_'+Math.random().toString(36).slice(2,9); }
  function todayStr(){ const d = new Date(); return d.toISOString().slice(0,10); }
  function pick(arr, fn){ const out=[]; for(const x of arr){ if(fn(x)) out.push(x); } return out; }

  const DB = {
    keys, enums,
    version(){ const db = load(); return db.version || '0.1.0'; },

    ensure(){ const db = load();
      if(!db.version){
        db.version = '0.1.0';
        // usuário admin padrão
        const admin = { id: uid('user'), nome:'Administrador', user:'admin', cpf:'000.000.000-00',
          nasc:null, funcao:6, especialidade:0, setor:1, senha:'admin', mustChange:false, canAtender:false };
        db.users = [admin];
        db.videos = {
          v1:'https://www.youtube.com/watch?v=LLpNUqHVam8&list=PLvxMT14mTrhFT_CPzv9JihHU2gd_V0ysl&ab_channel=SBT', v1durMin:60,
          v2:'https://www.youtube.com/watch?v=Tj8Lc1WGgWE&list=PLvxMT14mTrhE9pCNR-XnJ29QoNkiZe468&ab_channel=RecordNews', v2durMin:1
        };
        db.banners = { b1:[], b2:[] };
        db.pacientes = [];
        db.senhas = { g1:{last:0, fila:[]}, g2:{last:0, fila:[]}, g3:{last:0, fila:[]}, ultimas:[] };
        save(db);
      }
      // reset diário se necessário
      DB.ensureDailyReset();
    },

    ensureDailyReset(){
      const last = localStorage.getItem(keys.lastReset);
      const today = todayStr();
      if(last !== today){
        // reset listas e senhas
        const db = load();
        if(db.pacientes){
          db.pacientes = db.pacientes.filter(p=> p.status==='atendido' ? true : false); // mantém histórico atendidos, limpa espera/chamado/ausente
        } else db.pacientes = [];
        db.senhas = { g1:{last:0, fila:[]}, g2:{last:0, fila:[]}, g3:{last:0, fila:[]}, ultimas:[] };
        save(db);
        localStorage.setItem(keys.calls, JSON.stringify([]));
        localStorage.setItem(keys.current, 'null');
        localStorage.setItem(keys.lastReset, today);
      }
    },

    // ===== Usuários =====
    getUsers(){ return load().users || []; },
    getUser(id){ return (load().users||[]).find(u=> String(u.id)===String(id)); },
    addUser(data){
      const db = load();
      const senhaAuto = Array.from({length:8}).map(()=> '0123456789'[Math.floor(Math.random()*10)]).join('');
      const novo = { id: uid('user'), nome:data.nome, user:data.user||'', cpf:data.cpf||'', nasc:data.nasc||null,
        funcao:data.funcao||1, especialidade:data.especialidade||0, setor:data.setor||1,
        senha:senhaAuto, mustChange:true, canAtender: !!data.canAtender };
      db.users = db.users || []; db.users.push(novo); save(db);
      return { ok:true, msg:'Usuário salvo. Senha: '+senhaAuto, user:novo };
    },
    updateUser(u){ const db = load(); const i = (db.users||[]).findIndex(x=>x.id===u.id); if(i>=0){ db.users[i]=u; save(db);} },
    delUser(id){ const db = load(); db.users = (db.users||[]).filter(u=> u.id!==id); save(db); },
    enumFuncao(n){ return enums.funcoes[+n-1]; },
    enumEspecialidade(n){ return enums.especialidades[+n-1]; },
    enumSetor(n){ return enums.setores[+n-1]; },

    login(userOrCpf, pass){
      const u = (load().users||[]).find(x=> x.user===userOrCpf || x.cpf===userOrCpf);
      if(!u) return {ok:false, msg:'Usuário não encontrado.'};
      if(u.senha !== pass) return {ok:false, msg:'Senha incorreta.'};
      return {ok:true, user:u};
    },
    changePassword(userId, newPass){
      const db = load(); const u = (db.users||[]).find(x=>x.id===userId); if(u){ u.senha = newPass; u.mustChange=false; save(db); }
    },
    setSessionUser(id){ localStorage.setItem(keys.session, String(id)); },
    getSessionUser(){ const id = localStorage.getItem(keys.session); return id? DB.getUser(id) : null; },

    // ===== Vídeos =====
    getVideos(){ return load().videos || {}; },
    setVideos(v){ const db = load(); db.videos = v; save(db); },

    // ===== Banners =====
    getBanner(idx){ const b = load().banners || {b1:[], b2:[]}; return (idx===1 ? b.b1 : b.b2) || []; },
    setBanner(idx, arr){ const db = load(); db.banners = db.banners || {b1:[], b2:[]}; if(idx===1) db.banners.b1 = arr; else db.banners.b2 = arr; save(db); },

    // ===== Pacientes / Fila =====
    getPacientes(){ return load().pacientes || []; },
    getPaciente(id){ return (load().pacientes||[]).find(p=> String(p.id)===String(id)); },
    updatePaciente(p){ const db=load(); const i=(db.pacientes||[]).findIndex(x=>x.id===p.id); if(i>=0){ db.pacientes[i]=p; save(db); } },
    addPaciente(data){
      const db = load();
      const p = {
        id: uid('pac'),
        nome: data.nome, idade: data.idade??null, prioridade: !!data.prioridade,
        tipo: data.tipo, exame: data.exame||null,
        profissional: data.profissional, especialidade: data.especialidade, setor: data.setor,
        status:'espera', criadoEm: Date.now(), chamadoEm:null, atendidoEm:null, ausente:false
      };
      db.pacientes = db.pacientes||[]; db.pacientes.push(p); save(db); return p;
    },
    removerPaciente(id){ const db = load(); db.pacientes = (db.pacientes||[]).filter(p=> p.id!==id); save(db); },
    getFilaByProf(profId){
      const arr = pick(DB.getPacientes(), p=> String(p.profissional)===String(profId) && p.status!=='atendido');
      // prioridade primeiro, depois antigos
      return arr.sort((a,b)=> (b.prioridade - a.prioridade) || (a.criadoEm - b.criadoEm));
    },
    moveInQueue(profId, pid, dir){
      const db=load(); const list = DB.getFilaByProf(profId).map(p=>p.id);
      const i=list.indexOf(pid); if(i<0) return;
      const target = i+dir; if(target<0||target>=list.length) return;
      // troca timestamps para reordenar: menor criadoEm fica antes
      const pa = DB.getPaciente(list[i]); const pb = DB.getPaciente(list[target]);
      const t = pa.criadoEm; pa.criadoEm = pb.criadoEm; pb.criadoEm = t; DB.updatePaciente(pa); DB.updatePaciente(pb);
    },
    callNext(profId){
      const fila = DB.getFilaByProf(profId).filter(p=>p.status==='espera');
      const p = fila[0]; if(!p) return null;
      p.status='chamado'; p.chamadoEm = Date.now(); DB.updatePaciente(p);
      // agenda ausente automático em 30s, se ainda não atendido
      setTimeout(()=>{
        const latest = DB.getPaciente(p.id);
        if(latest && latest.status==='chamado'){ latest.status='ausente'; latest.ausente=true; DB.updatePaciente(latest); }
      }, 30000);
      // emite para painel
      DB.enqueueCall(p);
      DB.setCurrentCall(p);
      return p;
    },
    markAtendido(id){ const p=DB.getPaciente(id); if(p){ p.status='atendido'; p.atendidoEm=Date.now(); DB.updatePaciente(p);} },
    markAusente(id){ const p=DB.getPaciente(id); if(p){ p.status='ausente'; p.ausente=true; DB.updatePaciente(p);} },

    // ===== Chamada visual (painel) =====
    enqueueCall(p){ const q = DB.peekCallQueueAll(); q.push(p); localStorage.setItem(keys.calls, JSON.stringify(q)); },
    dequeueCall(){ const q = DB.peekCallQueueAll(); const item = q.shift(); localStorage.setItem(keys.calls, JSON.stringify(q)); return item; },
    peekCallQueue(){ const q = DB.peekCallQueueAll(); return q.length? q[0]: null; },
    peekCallQueueAll(){ try{ return JSON.parse(localStorage.getItem(keys.calls)) || []; }catch(_){ return []; } },
    setCurrentCall(p){ localStorage.setItem(keys.current, JSON.stringify(p)); },
    getCurrentCall(){ try{ return JSON.parse(localStorage.getItem(keys.current)); }catch(_){ return null; } },

    // ===== Senhas (guichê) =====
    getSenhasCtrl(){ return load().senhas || { g1:{last:0,fila:[]}, g2:{last:0,fila:[]}, g3:{last:0,fila:[]}, ultimas:[] }; },
    gerarSenha(guiche){
      const db = load(); const key = 'g'+guiche; db.senhas = db.senhas || {g1:{last:0,fila:[]},g2:{last:0,fila:[]},g3:{last:0,fila:[]},ultimas:[]};
      db.senhas[key].last = (db.senhas[key].last||0)+1;
      db.senhas[key].fila.push(db.senhas[key].last);
      save(db); return db.senhas[key].last;
    },
    chamarProximaSenha(){
      const db = load(); const pickKey = ['g1','g2','g3'].find(k=> (db.senhas[k].fila||[]).length );
      if(!pickKey) return null;
      const numero = db.senhas[pickKey].fila.shift();
      db.senhas.ultimas.push({guiche: parseInt(pickKey.slice(1),10), numero, em: Date.now()});
      save(db);
      return `G-${parseInt(pickKey.slice(1),10)} • ${numero}`;
    },
  };

  // inicializa
  DB.ensure();
  // checagem periódica de reset
  setInterval(DB.ensureDailyReset, 60*1000);

  global.DB = DB;

})(window);
