import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

// ─────────────────────────────────────────────────────────────
// Credit Modal — Send or Request credits with proper UI
// ─────────────────────────────────────────────────────────────
function CreditModal({ mode, partner, myCredits, onClose, onConfirm }) {
  const [amount, setAmount] = useState(10);
  const [skill,  setSkill]  = useState('');
  const isSend = mode === 'send';

  return (
    <div
      style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ background:'var(--bg-card)', borderRadius:'var(--radius-xl)', border:'1px solid var(--border)', boxShadow:'var(--shadow-lg)', padding:28, width:'100%', maxWidth:400, animation:'fadeIn 0.18s ease' }}>
        {/* Header */}
        <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:22 }}>
          <div style={{ width:46, height:46, borderRadius:'50%', background:'linear-gradient(135deg,var(--primary),var(--secondary))', display:'flex', alignItems:'center', justifyContent:'center', color:'white', fontWeight:700, fontSize:'1.1rem', flexShrink:0, overflow:'hidden' }}>
            {partner?.avatar ? <img src={partner.avatar} alt="" style={{ width:'100%',height:'100%',objectFit:'cover',borderRadius:'50%' }} /> : partner?.name?.[0]}
          </div>
          <div>
            <div style={{ fontWeight:700, fontSize:'0.97rem', color:'var(--text-primary)' }}>
              {isSend ? `Pay Credits to ${partner?.name}` : `Request Credits from ${partner?.name}`}
            </div>
            <div style={{ fontSize:'0.74rem', color:'var(--text-muted)', marginTop:2 }}>
              {isSend ? `Your balance: 💎 ${myCredits}` : 'They will receive a notification to pay you'}
            </div>
          </div>
        </div>

        {/* Amount presets */}
        <div style={{ marginBottom:14 }}>
          <label style={{ display:'block', fontSize:'0.78rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:8 }}>Amount (Credits)</label>
          <div style={{ display:'flex', gap:7, marginBottom:10 }}>
            {[5,10,20,50].map(v => (
              <button key={v} type="button" onClick={() => setAmount(v)}
                style={{ flex:1, padding:'8px 0', borderRadius:'var(--radius-md)', border: amount===v ? '2px solid var(--primary)' : '1px solid var(--border)', background: amount===v ? (isSend ? 'rgba(34,197,94,0.12)' : 'rgba(155,124,212,0.12)') : 'var(--bg-input)', color: amount===v ? (isSend ? '#166534' : '#4a1a6a') : 'var(--text-secondary)', fontWeight: amount===v ? 700 : 400, cursor:'pointer', fontSize:'0.85rem', fontFamily:'var(--font-body)' }}>
                {v}
              </button>
            ))}
          </div>
          <input type="number" min={1} max={isSend ? myCredits : 9999} value={amount}
            onChange={e => setAmount(Math.max(1, parseInt(e.target.value) || 1))}
            className="input-field" style={{ textAlign:'center', fontSize:'1.1rem', fontWeight:700 }} />
          {isSend && amount > myCredits && (
            <div style={{ fontSize:'0.75rem', color:'#dc2626', marginTop:5 }}>⚠️ You only have {myCredits} credits</div>
          )}
        </div>

        {/* Skill / reason */}
        <div style={{ marginBottom:22 }}>
          <label style={{ display:'block', fontSize:'0.78rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:6 }}>
            For which skill? <span style={{ fontWeight:400 }}>(optional)</span>
          </label>
          <input type="text" value={skill} onChange={e => setSkill(e.target.value)}
            placeholder="e.g. Python, JEE Maths, Data Structures..." className="input-field" />
        </div>

        {/* Actions */}
        <div style={{ display:'flex', gap:10 }}>
          <button type="button" className="btn-secondary" onClick={onClose} style={{ flex:1, padding:11 }}>Cancel</button>
          <button type="button" className="btn-primary" onClick={() => onConfirm(amount, skill)}
            disabled={isSend && amount > myCredits}
            style={{ flex:2, padding:11, fontSize:'0.93rem' }}>
            {isSend ? `Send ${amount} 💎` : `Request ${amount} 💎`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main SkillBarter Page
// ─────────────────────────────────────────────────────────────
export default function SkillBarter() {
  const { user, API, updateUser } = useAuth();
  const navigate = useNavigate();

  const [matches, setMatches] = useState([]);
  const [txs,     setTxs]     = useState([]);
  const [tab,     setTab]     = useState('barter');
  const [loading, setLoading] = useState(true);
  const [modal,   setModal]   = useState(null); // { mode:'send'|'request', partner }

  // ── Load data ──────────────────────────────────────────────
  const loadTransactions = useCallback(() => {
    axios.get(`${API}/skills/transactions`).then(r => setTxs(r.data)).catch(() => {});
  }, [API]);

  useEffect(() => {
    axios.get(`${API}/match-requests/accepted`)
      .then(r => {
        const list = r.data.map(req => {
          const partner = req.from_user?.id === user?.id ? req.to_user : req.from_user;
          if (!partner) return null;
          return {
            id:            partner.id,
            name:          partner.name,
            avatar:        partner.avatar,
            college:       partner.college,
            can_teach_you: partner.skills_have || [],
            you_can_teach: partner.skills_want || [],
            skill_credits: partner.skill_credits || 0,
          };
        }).filter(Boolean);
        setMatches(list);
      })
      .catch(() => {
        axios.get(`${API}/matching/skill-barter`).then(r => setMatches(r.data)).catch(() => {});
      })
      .finally(() => setLoading(false));

    loadTransactions();
  }, [API, user, loadTransactions]);

  // ── Confirm send credits ───────────────────────────────────
  const handleSendConfirm = async (amount, skill) => {
    const partner = modal.partner;
    setModal(null);
    try {
      await axios.post(`${API}/skills/transfer`, {
        to_user_id: partner.id, amount,
        reason: skill ? `Teaching: ${skill}` : 'Skill exchange',
        skill,
      });
      toast.success(`Sent ${amount} 💎 to ${partner.name}!`);
      loadTransactions();
      if (updateUser) updateUser({ skill_credits: Math.max(0, (user?.skill_credits || 0) - amount) });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Transfer failed');
    }
  };

  // ── Confirm request credits ────────────────────────────────
  const handleRequestConfirm = async (amount, skill) => {
    const partner = modal.partner;
    setModal(null);
    try {
      await axios.post(`${API}/skills/request-credits`, {
        from_user_id: partner.id, amount, skill,
      });
      toast.success(`Request sent to ${partner.name}! They'll be notified 🔔`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Request failed');
    }
  };

  const onConfirm = modal?.mode === 'send' ? handleSendConfirm : handleRequestConfirm;

  // ── Totals ─────────────────────────────────────────────────
  const totalReceived = txs.filter(t => t.direction === 'received').reduce((s, t) => s + (t.amount || 0), 0);
  const totalSent     = txs.filter(t => t.direction === 'sent').reduce((s, t) => s + (t.amount || 0), 0);

  return (
    <div style={{ padding:'20px 24px', maxWidth:1000, margin:'0 auto' }}>
      {/* Title */}
      <div style={{ marginBottom:20 }}>
        <h1 style={{ fontFamily:'var(--font-display)', fontSize:'1.7rem', marginBottom:4, color:'var(--text-primary)' }}>🔄 Skill Barter</h1>
        <p style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>Exchange skills with your mutual matches — teach what you know, learn what you want</p>
      </div>

      {/* Credits banner */}
      <div style={{ background:'linear-gradient(135deg,var(--primary),var(--secondary))', borderRadius:'var(--radius-lg)', padding:'18px 24px', marginBottom:24, color:'white', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:12 }}>
        <div>
          <div style={{ fontSize:'0.82rem', opacity:0.85, marginBottom:4 }}>Your Skill Credits</div>
          <div style={{ fontSize:'2.2rem', fontWeight:700, fontFamily:'var(--font-display)', lineHeight:1 }}>💎 {user?.skill_credits || 0}</div>
        </div>
        <div style={{ display:'flex', gap:24 }}>
          <div style={{ textAlign:'center' }}>
            <div style={{ fontSize:'1.3rem', fontWeight:700 }}>+{totalReceived}</div>
            <div style={{ fontSize:'0.72rem', opacity:0.8 }}>Received</div>
          </div>
          <div style={{ textAlign:'center' }}>
            <div style={{ fontSize:'1.3rem', fontWeight:700 }}>−{totalSent}</div>
            <div style={{ fontSize:'0.72rem', opacity:0.8 }}>Sent</div>
          </div>
        </div>
        <div style={{ opacity:0.85, fontSize:'0.8rem', textAlign:'right' }}>
          <div>📖 Teach skills → Earn credits</div>
          <div>🎓 Spend credits → Learn skills</div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display:'flex', gap:6, marginBottom:22 }}>
        {[['barter','🔄 Barter Matches'],['history','📜 Credit History']].map(([k,l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} style={{ padding:'8px 20px', borderRadius:'var(--radius-full)', background: tab===k ? 'var(--primary)' : 'var(--bg-card)', color: tab===k ? 'white' : 'var(--text-secondary)', fontWeight:600, cursor:'pointer', fontSize:'0.83rem', border: tab===k ? 'none' : '1px solid var(--border)', fontFamily:'var(--font-body)', transition:'all 0.18s' }}>{l}</button>
        ))}
      </div>

      {/* ── Barter Matches ───────────────────────────────── */}
      {tab === 'barter' && (
        loading
          ? <div style={{ textAlign:'center', padding:48, color:'var(--text-muted)' }}><div style={{ fontSize:'2rem', marginBottom:10 }}>🔄</div>Loading your barter matches...</div>
          : matches.length === 0
            ? (
              <div style={{ textAlign:'center', padding:60, color:'var(--text-muted)' }}>
                <div style={{ fontSize:'2.5rem', marginBottom:12 }}>🔄</div>
                <div style={{ fontWeight:600, marginBottom:6, color:'var(--text-primary)' }}>No barter matches yet</div>
                <div style={{ fontSize:'0.85rem', marginBottom:18 }}>Barter unlocks once you mutually accept a match request</div>
                <button type="button" className="btn-primary" onClick={() => navigate('/matching')}>🔍 Find Partners</button>
              </div>
            )
            : (
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))', gap:16 }}>
                {matches.map(m => (
                  <div key={m.id} className="card" style={{ display:'flex', flexDirection:'column', gap:12 }}>
                    {/* Partner header */}
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <div style={{ width:46, height:46, borderRadius:'50%', background:'linear-gradient(135deg,var(--primary),var(--secondary))', display:'flex', alignItems:'center', justifyContent:'center', color:'white', fontWeight:700, fontSize:'1.1rem', overflow:'hidden', flexShrink:0 }}>
                        {m.avatar ? <img src={m.avatar} alt="" style={{ width:'100%',height:'100%',objectFit:'cover' }} /> : m.name?.[0]}
                      </div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontWeight:700, fontSize:'0.93rem', color:'var(--text-primary)' }}>{m.name}</div>
                        <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>{m.college} · 💎 {m.skill_credits} credits</div>
                      </div>
                      <span style={{ fontSize:'0.68rem', padding:'2px 8px', borderRadius:'var(--radius-full)', background:'rgba(34,197,94,0.1)', color:'#166534', fontWeight:600 }}>✅ Matched</span>
                    </div>

                    {/* They can teach you */}
                    {m.can_teach_you?.length > 0 && (
                      <div>
                        <div style={{ fontSize:'0.68rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:5 }}>They can teach YOU</div>
                        <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                          {m.can_teach_you.slice(0,5).map(s => <span key={s} style={{ padding:'3px 9px', borderRadius:'var(--radius-full)', fontSize:'0.71rem', background:'var(--accent-mint)', color:'#1a5a3a', fontWeight:500 }}>{s}</span>)}
                          {m.can_teach_you.length > 5 && <span style={{ fontSize:'0.7rem', color:'var(--text-muted)' }}>+{m.can_teach_you.length-5}</span>}
                        </div>
                      </div>
                    )}

                    {/* You can teach them */}
                    {m.you_can_teach?.length > 0 && (
                      <div>
                        <div style={{ fontSize:'0.68rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:5 }}>YOU can teach them</div>
                        <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                          {m.you_can_teach.slice(0,5).map(s => <span key={s} style={{ padding:'3px 9px', borderRadius:'var(--radius-full)', fontSize:'0.71rem', background:'var(--accent-lavender)', color:'#4a1a6a', fontWeight:500 }}>{s}</span>)}
                          {m.you_can_teach.length > 5 && <span style={{ fontSize:'0.7rem', color:'var(--text-muted)' }}>+{m.you_can_teach.length-5}</span>}
                        </div>
                      </div>
                    )}

                    {m.can_teach_you?.length === 0 && m.you_can_teach?.length === 0 && (
                      <p style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>Complete your skill profile to see barter opportunities</p>
                    )}

                    {/* Action buttons */}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:7, marginTop:4 }}>
                      <button type="button" className="btn-primary" style={{ fontSize:'0.78rem', padding:'8px 4px' }} onClick={() => navigate(`/chat/${m.id}`)}>💬 Chat</button>
                      <button type="button" className="btn-secondary" style={{ fontSize:'0.78rem', padding:'8px 4px' }} onClick={() => setModal({ mode:'send', partner:m })} title="Pay them for teaching you">💎 Pay</button>
                      <button type="button" onClick={() => setModal({ mode:'request', partner:m })} title="Ask them to pay you for teaching"
                        style={{ fontSize:'0.78rem', padding:'8px 4px', borderRadius:'var(--radius-md)', background:'rgba(155,124,212,0.12)', border:'1px solid rgba(155,124,212,0.3)', color:'#4a1a6a', fontWeight:600, cursor:'pointer', fontFamily:'var(--font-body)', transition:'all 0.15s' }}>🙏 Request</button>
                    </div>
                  </div>
                ))}
              </div>
            )
      )}

      {/* ── Credit History ───────────────────────────────── */}
      {tab === 'history' && (
        txs.length === 0
          ? <div style={{ textAlign:'center', padding:48, color:'var(--text-muted)' }}><div style={{ fontSize:'2rem', marginBottom:10 }}>📜</div>No credit transactions yet</div>
          : (
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {/* Summary cards */}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:16 }}>
                <div style={{ background:'rgba(34,197,94,0.08)', border:'1px solid rgba(34,197,94,0.2)', borderRadius:'var(--radius-md)', padding:'12px 16px' }}>
                  <div style={{ fontSize:'0.72rem', color:'#166534', fontWeight:700, textTransform:'uppercase', marginBottom:4 }}>Total Received</div>
                  <div style={{ fontSize:'1.5rem', fontWeight:700, color:'#166534' }}>+{totalReceived} 💎</div>
                </div>
                <div style={{ background:'rgba(245,158,11,0.08)', border:'1px solid rgba(245,158,11,0.2)', borderRadius:'var(--radius-md)', padding:'12px 16px' }}>
                  <div style={{ fontSize:'0.72rem', color:'#b45309', fontWeight:700, textTransform:'uppercase', marginBottom:4 }}>Total Sent</div>
                  <div style={{ fontSize:'1.5rem', fontWeight:700, color:'#b45309' }}>−{totalSent} 💎</div>
                </div>
              </div>

              {/* Transaction rows */}
              {txs.map((t, i) => {
                const isSent = t.direction === 'sent';
                // other_user can be {name,id} object or plain string — handle both
                const otherName = typeof t.other_user === 'object' ? t.other_user?.name : (t.other_user || t.other_name || 'Unknown');
                const otherId   = typeof t.other_user === 'object' ? t.other_user?.id   : null;
                return (
                  <div key={t.id || i} className="card"
                    style={{ display:'flex', alignItems:'center', gap:14, padding:'13px 16px', borderLeft:`3px solid ${isSent ? '#f59e0b' : '#22c55e'}` }}>
                    <div style={{ width:38, height:38, borderRadius:'var(--radius-md)', background: isSent ? 'rgba(245,158,11,0.12)' : 'rgba(34,197,94,0.12)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.1rem', flexShrink:0 }}>
                      {isSent ? '📤' : '📥'}
                    </div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:'0.88rem', fontWeight:700, color:'var(--text-primary)', marginBottom:2 }}>
                        {isSent
                          ? <>Sent to <span style={{ color:'var(--primary)', cursor: otherId ? 'pointer' : 'default' }} onClick={() => otherId && navigate(`/profile/${otherId}`)}>{otherName}</span></>
                          : <>Received from <span style={{ color:'#166534', cursor: otherId ? 'pointer' : 'default' }} onClick={() => otherId && navigate(`/profile/${otherId}`)}>{otherName}</span></>
                        }
                      </div>
                      <div style={{ fontSize:'0.76rem', color:'var(--text-secondary)', marginBottom:2 }}>
                        {t.skill ? `📖 ${t.skill}` : t.reason || 'Skill exchange'}
                      </div>
                      <div style={{ fontSize:'0.7rem', color:'var(--text-muted)' }}>🕐 {t.created_at || 'Unknown date'}</div>
                    </div>
                    <div style={{ fontWeight:800, fontSize:'1.05rem', color: isSent ? '#b45309' : '#166534', flexShrink:0, textAlign:'right', minWidth:64 }}>
                      {isSent ? '−' : '+'}{t.amount} 💎
                    </div>
                  </div>
                );
              })}
            </div>
          )
      )}

      {/* Modal */}
      {modal && (
        <CreditModal
          mode={modal.mode}
          partner={modal.partner}
          myCredits={user?.skill_credits || 0}
          onClose={() => setModal(null)}
          onConfirm={onConfirm}
        />
      )}

      <style>{`@keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}`}</style>
    </div>
  );
}
