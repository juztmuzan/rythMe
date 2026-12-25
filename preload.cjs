const { contextBridge, ipcRenderer } = require('electron');

// Electron puts "Error invoking remote method 'x': Error:" before our own message; people see these texts.
const invoke = channel => (...args) => ipcRenderer.invoke(channel, ...args)
  .catch(e => { throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')); });
const listen = channel => fn => {
  const handler = (_e, ...args) => fn(...args);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('api', {
  lang: ipcRenderer.sendSync('app:lang'),
  yt: {
    search: invoke('yt:search'), suggest: invoke('yt:suggest'), radio: invoke('yt:radio'),
    alternatives: invoke('yt:alternatives'), album: invoke('yt:album'), playlist: invoke('yt:playlist'),
    artist: invoke('yt:artist'), home: invoke('yt:home'), match: invoke('yt:match'), quality: invoke('yt:quality'),
  },
  sound: { facts: invoke('sound:facts'), inspect: invoke('sound:inspect'), stopInspect: invoke('sound:stopInspect'), onInspect: listen('sound:inspecting') },
  ytSpeed: invoke('yt:speed'), ytLook: invoke('yt:look'),
  autoEq: { index: invoke('eq:index'), fetch: invoke('eq:fetch') },
  watch: { set: want => ipcRenderer.send('watch:set', want), onChange: listen('watch') },
  lyrics: { candidates: invoke('lyrics:candidates'), get: invoke('lyrics:get'), search: invoke('lyrics:search'), custom: invoke('lyrics:custom'), translate: invoke('lyrics:translate'), romanize: invoke('lyrics:romanize') },
  importer: {
    link: invoke('import:link'), file: invoke('import:file'),
    onProgress: listen('import:progress'),
  },
  local: { pickFolder: invoke('local:pickFolder'), scan: invoke('local:scan'), onProgress: listen('local:progress') },
  song: { info: invoke('song:info'), lookup: invoke('song:lookup'), show: invoke('song:show') },
  store: { get: invoke('store:get'), set: invoke('store:set') },
  backup: { export: invoke('backup:export'), import: invoke('backup:import') },
  file: { save: invoke('file:save'), show: invoke('file:show') },
  openExternal: invoke('open:external'),
  spotify: {
    connect: invoke('spotify:connect'), status: invoke('spotify:status'), disconnect: invoke('spotify:disconnect'), library: invoke('spotify:library'),
    liked: invoke('spotify:liked'), playlist: invoke('spotify:playlist'), album: invoke('spotify:album'), search: invoke('spotify:search'),
  },
  account: { connect: invoke('account:connect'), logout: invoke('account:logout'), status: invoke('account:status'), library: invoke('account:library') },
  downloads: {
    list: invoke('downloads:list'),
    add: invoke('downloads:add'), addMany: invoke('downloads:addMany'),
    cancel: invoke('downloads:cancel'), remove: invoke('downloads:remove'),
    pickDir: invoke('downloads:pickDir'), resetDir: invoke('downloads:resetDir'), openDir: invoke('downloads:openDir'),
    onSnapshot: listen('downloads:snapshot'),
  },
  app: { setLang: invoke('app:setLang'), icon: invoke('app:icon'), theme: invoke('app:theme'), specs: invoke('app:specs'), online: invoke('app:online'), fullscreen: invoke('window:fullscreen'), focusMain: invoke('window:focusMain'),
    onClosing: listen('app:closing'), onAway: listen('app:away'), onFull: listen('app:full'), saved: () => ipcRenderer.send('app:saved') },
  remote: { start: invoke('remote:start'), stop: invoke('remote:stop'), info: invoke('remote:info'), onPhones: listen('remote:phones') },
  // now-playing state broadcast and remote commands
  sendState: state => ipcRenderer.send('np', state),
  sendQueue: songs => ipcRenderer.send('queue', songs),
  onState: listen('np'),
  command: (cmd, arg) => ipcRenderer.send('command', cmd, arg),
  onCommand: listen('command'),
  engine: {
    set: cfg => ipcRenderer.send('engine:set', cfg),
    onSet: listen('engine:set'),
    status: ok => ipcRenderer.send('engine:status', ok),
    get: invoke('engine:get'),
    onStatus: listen('engine:status'),
    quiet: q => ipcRenderer.send('engine:quiet', q),
    onQuiet: listen('engine:quiet'),
  },
});
