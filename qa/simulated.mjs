import { start } from '../server.mjs';
start({
  key: 'a-test-value',
  serveBar: null,
  onLaunch: console.log,
  desktopAction: async (action, value) => action==='focus'?'missing':action==='select-search-by'||action==='select-court'?'courtSelected':(action === 'control' ? 'numbered' : 'browserSent'),
  serveVoice: (_, event, end, Socket, options) => {
    let closed = false;
    setTimeout(() => {
      if (!closed) event({ ready: true });
    }, 150);
    return {
      audio() {},
      mute() {},
      stop() {
        closed = true;
        end();
      },
      video() {
        return true;
      },
      text(t) {
        if(t==='recover')event({id:'stuck',direct:{kind:'focus',value:'Chrome'}});
        else if (t === 'point') event({ id: 'mark', mark: { x: 55, y: 65, label: 'Next button' } });
        else if (t === 'steps')
          event({ id: 'flow', steps: ['Wait 1 second', 'Set a timer for 1 minute'] });
        else if (t === 'act')
          event({ id: 'app', direct: { kind: 'navigate', value: 'chrome https://youtube.com/' } });
        else {
          event({ reply: 'Received ' + t });
          event({ end: true });
        }
        return true;
      },
      respond(id, result) {
        if(id==='stuck'&&result.includes('different approach')){
          event({id:'alternative',steps:['Visit example.org']});return;
        }
        event({ reply: result });
        event({ end: true });
      },
    };
  },
});
