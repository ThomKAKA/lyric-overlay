import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('overlay', {
  onTick: (cb) => ipcRenderer.on('playback:tick', (_e, d) => cb(d)),
  onTrack: (cb) => ipcRenderer.on('track:changed', (_e, d) => cb(d)),
  onLyric: (cb) => ipcRenderer.on('lyric:ready', (_e, d) => cb(d)),
  onMissing: (cb) => ipcRenderer.on('lyric:missing', (_e, d) => cb(d)),
  onMode: (cb) => ipcRenderer.on('overlay:mode', (_e, d) => cb(d)),
  onVisibility: (cb) => ipcRenderer.on('overlay:visibility', (_e, d) => cb(d)),
  getSettings: () => ipcRenderer.invoke('overlay:get-settings'),
  setSettings: (patch) => ipcRenderer.send('overlay:set-settings', patch),
  setMode: (mode) => ipcRenderer.send('overlay:set-mode', mode),
  resizeTo: (w, h) => ipcRenderer.send('overlay:resize', { w, h }),
  getCover: (q) => ipcRenderer.invoke('overlay:cover', q),
  playPause: () => ipcRenderer.send('overlay:play-pause'),
  setHover: (hover) => ipcRenderer.send('overlay:hover', hover),
  hide: () => ipcRenderer.send('overlay:hide'),
  ready: () => ipcRenderer.send('overlay:ready'),
  report: (m) => ipcRenderer.send('overlay:report', m),
  quit: () => ipcRenderer.send('overlay:quit'),
});
