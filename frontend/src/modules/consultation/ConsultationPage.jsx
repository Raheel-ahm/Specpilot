import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as store from '../../services/store';
import { Badge, Button, Card, PageHeader, cx } from '../../components/ui';
import Icon from '../../components/icons';

// Stand-in for Model 1 (flan-t5 follow-up question generator).
const FOLLOW_UPS = [
  'Who are the main users of the system, and what does each of them need to do?',
  'Which feature is the most important for the first release?',
  'Are there any performance expectations, for example how many users at the same time?',
  'What should happen when something goes wrong, for example a failed payment or a lost connection?',
  'Does the system need to integrate with any existing software or hardware?',
  'Are there security or privacy rules the system must follow?',
  'Which devices or browsers must be supported?',
];

const GREETING = {
  role: 'ai',
  text: 'Hello. I will help capture the requirements for this project. To start, describe the idea in a few sentences.',
};

const SpeechRecognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

export default function ConsultationPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [messages, setMessages] = useState(() => store.getChat(projectId));
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [saved, setSaved] = useState(false);
  const endRef = useRef(null);
  const recRef = useRef(null);

  const thread = messages.length ? messages : [GREETING];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.length, thinking]);

  const send = (text) => {
    const content = text.trim();
    if (!content) return;
    const next = [...thread, { role: 'client', text: content }];
    setMessages(next);
    store.saveChat(projectId, next);
    setInput('');
    setSaved(false);
    setThinking(true);
    setTimeout(() => {
      const asked = next.filter((m) => m.role === 'ai').length - 1;
      const question =
        asked < FOLLOW_UPS.length
          ? FOLLOW_UPS[asked]
          : 'Thank you. I have enough to draft the requirements. You can save the transcript and send it to the NLP engine.';
      const withAi = [...next, { role: 'ai', text: question }];
      setMessages(withAi);
      store.saveChat(projectId, withAi);
      setThinking(false);
      if (speak && window.speechSynthesis) window.speechSynthesis.speak(new SpeechSynthesisUtterance(question));
    }, 900);
  };

  const toggleMic = () => {
    if (!SpeechRecognition) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => setInput((v) => `${v} ${e.results[0][0].transcript}`.trim());
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  const saveTranscript = async () => {
    const text = thread.filter((m) => m.role === 'client').map((m) => m.text).join(' ');
    await store.addSource(projectId, {
      name: `Consultation ${new Date().toLocaleString()}`,
      kind: 'Transcript',
      size: text.length,
      text,
    });
    setSaved(true);
  };

  const reset = () => {
    setMessages([]);
    store.saveChat(projectId, []);
    setSaved(false);
  };

  const clientTurns = thread.filter((m) => m.role === 'client').length;

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col">
      <PageHeader
        title="Consultation"
        description="Text or voice meeting. The assistant asks follow-up questions to fill in missing details."
        actions={
          <>
            <Button variant="ghost" size="sm" icon="trash" onClick={reset}>Clear</Button>
            {saved ? (
              <Button size="sm" icon="arrowRight" onClick={() => navigate('../nlp')}>Go to NLP</Button>
            ) : (
              <Button size="sm" icon="check" disabled={!clientTurns} onClick={saveTranscript}>Approve transcript</Button>
            )}
          </>
        }
      />

      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Text meeting
            <Badge>Model 1 (mock)</Badge>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500">
            <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} className="accent-slate-900" />
            Read questions aloud
          </label>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5">
          {thread.map((m, i) => (
            <div key={i} className={cx('flex gap-3', m.role === 'client' && 'flex-row-reverse')}>
              <div
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                  m.role === 'ai' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                )}
              >
                <Icon name={m.role === 'ai' ? 'sparkle' : 'user'} className="h-3.5 w-3.5" />
              </div>
              <div
                className={cx(
                  'max-w-[75%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed',
                  m.role === 'ai' ? 'bg-slate-50 text-slate-800' : 'bg-slate-900 text-white'
                )}
              >
                {m.text}
              </div>
            </div>
          ))}
          {thinking && (
            <div className="flex gap-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white">
                <Icon name="sparkle" className="h-3.5 w-3.5" />
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-50 px-3.5 py-3">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d * 120}ms` }} />
                ))}
              </div>
            </div>
          )}
          {saved && (
            <p className="text-center text-xs text-emerald-600">Transcript approved and saved as a source for the NLP engine.</p>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex items-center gap-2 border-t border-slate-100 p-3"
        >
          <button
            type="button"
            onClick={toggleMic}
            disabled={!SpeechRecognition}
            title={SpeechRecognition ? 'Voice input' : 'Voice input is not supported in this browser'}
            className={cx(
              'rounded-md p-2 transition',
              listening ? 'bg-red-50 text-red-600' : 'text-slate-500 hover:bg-slate-100',
              !SpeechRecognition && 'cursor-not-allowed opacity-40'
            )}
          >
            <Icon name="mic" />
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Listening...' : 'Type the client response'}
            className="h-9 flex-1 rounded-md border border-slate-200 px-3 text-sm outline-none focus:border-slate-400"
          />
          <Button type="submit" icon="send" disabled={!input.trim() || thinking}>Send</Button>
        </form>
      </Card>
    </div>
  );
}
