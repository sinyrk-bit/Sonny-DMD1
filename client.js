
const socket = io();
let state = null;
let lastAction = null;
let lastNoticeId = null;

const q = s => document.querySelector(s);
const suitLabel = { sword:"Sword", map:"Map", key:"Key", chest:"Chest", cannon:"Cannon", anchor:"Anchor", hook:"Hook", oracle:"Oracle", kraken:"Kraken", mermaid:"Mermaid" };
const artPath = suit => '/assets/cards/' + suit + '.png';

function miniCard(card) {
  return `<div class="mini" title="${suitLabel[card.suit]} ${card.value}" style="background-image:url(${artPath(card.suit)})">${card.value}</div>`;
}

function stackHTML(cards) {
  return `<div class="stackCards">${cards.map(miniCard).join('')}</div>`;
}

function setInvite(id) {
  const url = window.location.origin + '/?room=' + id;
  q('#inviteBox').innerHTML = `Einladungslink: <a href="${url}" target="_blank">${url}</a>`;
}

function showToast(text) {
  if (!text) return;
  const el = q('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 4200);
}

function renderDiscard() {
  q('#discardCount').textContent = state.discardCount;
  q('#discardPreview').innerHTML = (state.discardPreview || []).map(c => miniCard(c)).join('');
}

function cardHTML(card, extra = '') {
  return `
    <div class="card" data-cardid="${card.id}" ${extra}>
      <div class="cardTop"><span class="cardSuit">${suitLabel[card.suit]}</span><span class="cardValue">${card.value}</span></div>
      <div class="cardArt"><img src="${artPath(card.suit)}" alt="${suitLabel[card.suit]}"></div>
      <div class="cardBottom">${suitLabel[card.suit]}</div>
    </div>
  `;
}

function traitBadgeHTML(trait, sizeClass = 'traitThumb') {
  if (!trait) return '';
  return `<div class="traitBadge"><img class="${sizeClass}" src="${traitArtPath(trait.id)}" alt="${trait.name}"><div><b>${trait.name}</b><br>${trait.description}</div></div>`;
}

function renderTraitOverlay() {
  const grid = q('#traitGrid');
  if (!grid || !state) return;
  grid.innerHTML = state.players.map(p => `
    <div class="traitOverviewCard">
      <div class="traitOverviewTop">
        <img class="avatar" src="${p.avatar}" alt="${p.name}">
        <div>
          <div class="name">${p.name}</div>
          <div class="small">${p.connected ? 'Online' : 'Offline'}</div>
        </div>
      </div>
      ${p.trait ? `<div class="traitOverviewBody"><img class="traitPoster" src="${traitArtPath(p.trait.id)}" alt="${p.trait.name}"><div><div class="traitOverviewName">${p.trait.name}</div><div class="traitOverviewDesc">${p.trait.description}</div></div></div>` : '<div class="notice">Noch kein Trait zugewiesen.</div>'}
    </div>
  `).join('');
}

function renderPlayers() {
  if (!state) return;
  const me = state.players.find(p => p.id === state.you);
  const others = state.players.filter(p => p.id !== state.you);

  q('#opponents').innerHTML = others.map(p => {
    const topCards = Object.values(p.bankTop || {}).filter(Boolean).map(c => miniCard(c)).join('');
    return `
      <div class="playerCard ${p.index === state.turn && state.state === 'live' ? 'active' : ''}">
        <div class="playerTop">
          <img class="avatar" src="${p.avatar}">
          <div>
            <div class="name">${p.index === state.turn && state.state === 'live' ? '👉 ' : ''}${p.name}</div>
            <div class="small">${p.connected ? 'Online' : 'Offline'}</div>
          </div>
          <div class="score">${p.score}</div>
        </div>
        <div class="trait">${p.trait ? traitBadgeHTML(p.trait) : '<b>Kein Trait</b>'}</div>
        <div class="bankPreview">${topCards}</div>
      </div>
    `;
  }).join('');

  if (!me) {
    q('#mePanel').innerHTML = '<div class="small">Du bist noch keinem Raum beigetreten.</div>';
    return;
  }

  const stacks = Object.entries(me.bank)
    .filter(([, cards]) => cards && cards.length)
    .map(([suit, cards]) => `<div class="bankStack"><h4>${suitLabel[suit]} × ${cards.length}</h4>${stackHTML(cards)}</div>`)
    .join('');

  q('#mePanel').innerHTML = `
    <div class="meHeader">
      <img class="avatar" src="${me.avatar}">
      <div>
        <div class="meName">${me.index === state.turn && state.state === 'live' ? '👉 ' : ''}${me.name}</div>
        <div class="small">Deine Bank • ${me.bankTotalCards} Karten</div>
      </div>
      <div class="meScore">${me.score} Punkte</div>
    </div>
    <div class="trait meTrait">${me.trait ? traitBadgeHTML(me.trait, 'traitThumbLarge') : '<b>Kein Trait</b>'}</div>
    <div class="myBanks">${stacks || '<div class="notice">Noch keine gebankten Karten.</div>'}</div>
  `;
}

function renderChoices() {
  let pendingText = 'Ziehe Karten, aber buste nicht.';
  q('#peekBox').textContent = 'Oracle Peek: -';
  q('#choices').innerHTML = '';

  if (!state.pending) {
    q('#pendingInfo').innerHTML = pendingText;
    return;
  }

  const visiblePeek = state.pending.peek || state.pending.oraclePeek;
  if (visiblePeek?.length) {
    q('#peekBox').textContent = 'Oracle Peek: ' + visiblePeek.map(c => `${suitLabel[c.suit]} ${c.value}`).join(' • ');
    if (state.pending.type === 'oraclePeek') pendingText = 'Oracle aktiv: Du kannst jetzt ziehen oder banken.';
  }
  if (state.pending.type === 'kraken') {
    pendingText = `Kraken aktiv: noch ${state.pending.remaining} weitere Karte(n) ziehen.`;
  }
  if (state.pending.type === 'mapChoice') {
    pendingText = state.pending.options?.length ? 'Wähle 1 Karte aus dem Ablagestapel.' : 'Map hat aktuell keine Auswahl.';
    q('#choices').innerHTML = `<div class="choiceTitle">Map-Auswahl</div><div class="choiceGrid">${(state.pending.options || []).map(c => cardHTML(c, `data-action="map" data-card="${c.id}"`)).join('')}</div>`;
  }
  if (state.pending.type === 'hookChoice') {
    pendingText = `Wähle ${state.pending.picksLeft} Karte(n) aus deiner Bank.`;
    q('#choices').innerHTML = `<div class="choiceTitle">Hook-Auswahl</div><div class="choiceGrid">${(state.pending.options || []).map(c => cardHTML(c, `data-action="hook" data-card="${c.id}"`)).join('')}</div>`;
  }
  if (state.pending.type === 'cannonChoice') {
    pendingText = 'Wähle eine Kartenart in der gegnerischen Bank.';
    q('#choices').innerHTML = `<div class="choiceTitle">Cannon-Ziel</div><div class="choiceGrid">${(state.pending.options || []).map(o => cardHTML(o.card, `data-action="cannon" data-owner="${o.ownerId}" data-suit="${o.suit}"`)).join('')}</div>`;
  }

  q('#pendingInfo').innerHTML = pendingText;
}

function render() {
  if (!state) return;
  q('#roomId').textContent = state.id || '-';
  q('#status').textContent = state.state === 'lobby' ? 'Lobby' : state.state === 'live' ? 'Läuft' : 'Beendet';
  q('#deckCount').textContent = state.deckCount;
  renderDiscard();
  if (state.id) setInvite(state.id);

  renderPlayers();
  q('#playArea').innerHTML = state.playArea.map(c => cardHTML(c)).join('');
  q('#chat').innerHTML = state.chat.map(m => `<p class="chatMsg"><b>${m.name}:</b> ${m.text}</p>`).join('');
  q('#log').innerHTML = state.log.map(m => `<p class="logMsg">${m}</p>`).join('');
  q('#chat').scrollTop = q('#chat').scrollHeight;
  q('#log').scrollTop = q('#log').scrollHeight;
  renderChoices();
  renderTraitOverlay();

  const me = state.players.find(p => p.id === state.you);
  if (me) q('#name').value = me.name;

  const isMyTurn = state.players[state.turn] && state.players[state.turn].id === state.you;
  q('#startBtn').disabled = !(state.hostSocketId === state.you && state.state === 'lobby' && state.players.length >= 2);
  q('#drawBtn').disabled = !(isMyTurn && state.state === 'live' && (!state.pending || state.pending.type === 'kraken' || state.pending.type === 'oraclePeek'));
  q('#bankBtn').disabled = !(isMyTurn && state.state === 'live' && state.playArea.length && !state.pending?.required && !['mapChoice','hookChoice','cannonChoice'].includes(state.pending?.type));

  const latestNotice = state.notifications?.[state.notifications.length - 1];
  if (latestNotice && latestNotice.id !== lastNoticeId) {
    lastNoticeId = latestNotice.id;
    showToast(latestNotice.text);
  }

  if (state.state === 'ended' && state.winner) {
    q('#winScreen').classList.add('show');
    q('#winnerName').textContent = state.winner.name;
    q('#winnerScore').textContent = state.winner.score;
    q('#rank').innerHTML = state.winnerTable.map((r, i) => `<div class="rankRow"><span>#${i + 1} ${r.name}</span><b>${r.score} Punkte</b></div>`).join('');
  }
}

function getName() {
  return q('#name').value.trim() || 'Pirate';
}

q('#createBtn').onclick = () => socket.emit('createRoom', { name: getName() });
q('#joinBtn').onclick = () => socket.emit('joinRoom', { roomId: q('#roomCode').value.trim().toUpperCase(), name: getName() });
q('#renameBtn').onclick = () => socket.emit('renamePlayer', { name: getName() });
q('#startBtn').onclick = () => socket.emit('startGame');
q('#drawBtn').onclick = () => { lastAction = 'draw'; q('#sDraw').play().catch(() => {}); socket.emit('drawCard'); };
q('#bankBtn').onclick = () => { lastAction = 'bank'; q('#sBank').play().catch(() => {}); socket.emit('bankCards'); };
q('#sendChatBtn').onclick = () => {
  const text = q('#chatInput').value.trim();
  if (!text) return;
  socket.emit('chat', { text });
  q('#chatInput').value = '';
};

q('#chatInput').addEventListener('keydown', e => { if (e.key === 'Enter') q('#sendChatBtn').click(); });
q('#name').addEventListener('keydown', e => { if (e.key === 'Enter') q('#renameBtn').click(); });

q('#showTraitsBtn').onclick = () => q('#traitOverlay').classList.add('show');
q('#closeTraitsBtn').onclick = () => q('#traitOverlay').classList.remove('show');
q('#traitOverlay').addEventListener('click', e => {
  if (e.target.id === 'traitOverlay') q('#traitOverlay').classList.remove('show');
});

document.addEventListener('click', e => {
  const card = e.target.closest('.card[data-action]');
  if (!card) return;
  const action = card.dataset.action;
  if (action === 'map') socket.emit('chooseMap', { cardId: card.dataset.card });
  if (action === 'hook') socket.emit('chooseHook', { cardId: card.dataset.card });
  if (action === 'cannon') socket.emit('chooseCannon', { ownerId: card.dataset.owner, suit: card.dataset.suit });
});

socket.on('state', s => {
  state = s;
  render();
});
socket.on('errorMessage', msg => alert(msg));

const params = new URLSearchParams(location.search);
const roomFromUrl = params.get('room');
if (roomFromUrl) q('#roomCode').value = roomFromUrl.toUpperCase();
