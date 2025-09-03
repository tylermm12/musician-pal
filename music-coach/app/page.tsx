
"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, Square, Waveform, Music2, Sparkles, KeyRound, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";

// Libraries
import Meyda from "meyda";
import * as Tonal from "@tonaljs/tonal";

const A4 = 440;
const NOTE_NAMES_SHARP = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

function freqToMidi(freq: number) { return Math.round(69 + 12 * Math.log2(freq / A4)); }
function midiToFreq(m: number) { return A4 * Math.pow(2, (m - 69) / 12); }
function midiToNoteName(m: number) { const name = NOTE_NAMES_SHARP[(m % 12 + 12) % 12]; const octave = Math.floor(m / 12) - 1; return `${name}${octave}`; }
function nearestNoteData(freq: number) { const midi = freqToMidi(freq); const name = midiToNoteName(midi); const target = midiToFreq(midi); const cents = 1200 * Math.log2(freq / target); return { midi, name, cents, target }; }

const KS_MAJOR = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const KS_MINOR = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];

function rotate<T>(arr: T[], n: number): T[] { const k = ((n % arr.length) + arr.length) % arr.length; return arr.slice(k).concat(arr.slice(0, k)); }
function dot(a: number[], b: number[]) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
function normalize(v: number[]) { const max = Math.max(...v.map(Math.abs), 1e-9); return v.map((x) => x / max); }
function toPitchClassSet(chroma: number[], threshold = 0.35) { const max = Math.max(...chroma, 1e-9); const pcs: number[] = []; chroma.forEach((v, i) => { if (v / max >= threshold) pcs.push(i); }); return pcs; }
function pcsToNoteNames(pcs: number[]) { return pcs.map((p) => NOTE_NAMES_SHARP[p]); }

const MODES = [
  { name: "Ionian (Major)", degrees: [0,2,4,5,7,9,11] },
  { name: "Dorian", degrees: [0,2,3,5,7,9,10] },
  { name: "Phrygian", degrees: [0,1,3,5,7,8,10] },
  { name: "Lydian", degrees: [0,2,4,6,7,9,11] },
  { name: "Mixolydian", degrees: [0,2,4,5,7,9,10] },
  { name: "Aeolian (Natural Minor)", degrees: [0,2,3,5,7,8,10] },
  { name: "Locrian", degrees: [0,1,3,5,6,8,10] },
];
function modeFitScore(chroma: number[], tonicPC: number, degrees: number[]) {
  const norm = normalize(chroma); let s = 0;
  for (const d of degrees) { const pc = (tonicPC + d) % 12; s += norm[pc]; }
  return s / degrees.length;
}

const MAJOR_SUGGESTIONS: Record<string, string[]> = { I:["vi","IV","V"], ii:["V","IV"], iii:["vi","IV"], IV:["V","I"], V:["I","vi"], vi:["IV","ii"], vii:["I","iii"] };
const MINOR_SUGGESTIONS: Record<string, string[]> = { i:["iv","V","VI"], ii:["V","iv"], III:["VI","iv"], iv:["V","i"], V:["i","VI"], VI:["iv","ii"], vii:["i","III"] };
const MAJOR_DEGREES = ["I","ii","iii","IV","V","vi","vii°"];
const MINOR_DEGREES = ["i","ii°","III","iv","v","VI","VII"];

function getDiatonicTriads(tonic: string, isMajor: boolean) {
  const scale = isMajor ? Tonal.Scale.get(`${tonic} major`).notes : Tonal.Scale.get(`${tonic} natural minor`).notes;
  const degrees = isMajor ? MAJOR_DEGREES : MINOR_DEGREES;
  const triads: { numeral: string; name: string }[] = [];
  for (let i=0;i<7;i++){ const r=scale[i]; const third=scale[(i+2)%7]; const fifth=scale[(i+4)%7];
    const detected = Tonal.Chord.detect([r,third,fifth]); const name = detected[0] || `${r}${isMajor ? "" : "m"}`; triads.push({ numeral: degrees[i], name }); }
  return triads;
}
function chordToRomanInKey(chordName: string, tonic: string, isMajor: boolean) {
  try { const triads = getDiatonicTriads(tonic, isMajor); const match = triads.find((t) => t.name.split("/")[0] === chordName); return match?.numeral || "?"; } catch { return "?"; }
}

// Autocorrelation-based pitch detection
function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0; for (let i=0;i<SIZE;i++) rms += buf[i]*buf[i];
  rms = Math.sqrt(rms / SIZE); if (rms < 0.01) return -1;

  let r1 = 0, r2 = SIZE - 1, thresh = 0.2;
  for (let i=0;i<SIZE/2;i++) if (Math.abs(buf[i]) < thresh) { r1 = i; break; }
  for (let i=1;i<SIZE/2;i++) if (Math.abs(buf[SIZE - i]) < thresh) { r2 = SIZE - i; break; }
  buf = buf.slice(r1, r2); const newSize = buf.length;

  const c = new Array(newSize).fill(0);
  for (let i=0;i<newSize;i++){ for (let j=0;j<newSize - i;j++) c[i] = c[i] + buf[j] * buf[j+i]; }
  let d = 0; while (c[d] > c[d+1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i=d;i<newSize;i++){ if (c[i] > maxval) { maxval = c[i]; maxpos = i; } }
  let T0 = maxpos;
  const x1 = c[T0-1] || 0, x2 = c[T0] || 0, x3 = c[T0+1] || 0;
  const a = (x1 + x3 - 2*x2) / 2; const b = (x3 - x1) / 2; if (a) T0 = T0 - b / (2*a);
  const freq = sampleRate / T0; if (freq > 20 && freq < 5000) return freq; return -1;
}

export default function Page() {
  const [listening, setListening] = useState(false);
  const [freq, setFreq] = useState<number | null>(null);
  const [note, setNote] = useState<string>("–");
  const [cents, setCents] = useState<number>(0);
  const [chroma, setChroma] = useState<number[]>(new Array(12).fill(0));
  const [chord, setChord] = useState<string>("–");
  const [keyGuess, setKeyGuess] = useState<{ key: string; mode: string; score: number }[]>([]);
  const [advice, setAdvice] = useState<{ chords: string[]; scales: string[]; notes: string[] }>({ chords: [], scales: [], notes: [] });
  const [sensitivity, setSensitivity] = useState<number>(50);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timeDataRef = useRef<Float32Array | null>(null);
  const rafRef = useRef<number | null>(null);
  const meydaAnalyzerRef = useRef<any>(null);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyserRef.current = analyser;
      source.connect(analyser);
      const timeData = new Float32Array(analyser.fftSize);
      timeDataRef.current = timeData;

      meydaAnalyzerRef.current = Meyda.createMeydaAnalyzer({
        audioContext: audioCtx,
        source,
        bufferSize: 2048,
        featureExtractors: ["chroma"],
        callback: (features: any) => {
          if (features && features.chroma) {
            const raw = features.chroma as number[];
            const scaled = raw.map((x) => Math.max(0, x));
            setChroma((prev) => prev.map((v, i) => 0.7 * v + 0.3 * scaled[i]));
          }
        },
      });
      meydaAnalyzerRef.current.start();

      setListening(true);
      tick();
    } catch (err) {
      alert("Microphone access failed. Please allow microphone permissions.");
      console.error(err);
    }
  };

  const stop = () => {
    setListening(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    meydaAnalyzerRef.current?.stop();
    meydaAnalyzerRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setFreq(null);
  };

  const tick = () => {
    const analyser = analyserRef.current;
    const audioCtx = audioCtxRef.current;
    const timeData = timeDataRef.current;
    if (!analyser || !audioCtx || !timeData) return;

    analyser.getFloatTimeDomainData(timeData);
    const f = autoCorrelate(timeData, audioCtx.sampleRate);
    if (f > 0) {
      const { name, cents } = nearestNoteData(f);
      if (Math.abs(cents) < (100 - sensitivity) + 5 || f > 0) {
        setFreq(f);
        setNote(name);
        setCents(cents);
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const pcs = toPitchClassSet(chroma, 0.4);
    const names = pcsToNoteNames(pcs);
    if (names.length >= 2) {
      const detected = Tonal.Chord.detect(names);
      if (detected.length) setChord(detected[0]);
      else setChord("–");
    } else {
      setChord("–");
    }
  }, [chroma]);

  useEffect(() => {
    const chr = normalize(chroma);
    if (chr.reduce((a, b) => a + b, 0) < 0.01) return;

    const scores: { key: string; mode: string; score: number }[] = [];
    for (let tonic=0; tonic<12; tonic++) {
      const majProf = rotate(KS_MAJOR, tonic);
      const minProf = rotate(KS_MINOR, tonic);
      scores.push({ key: NOTE_NAMES_SHARP[tonic], mode: "major", score: dot(chr, majProf) });
      scores.push({ key: NOTE_NAMES_SHARP[tonic], mode: "minor", score: dot(chr, minProf) });
    }
    const sorted = scores.sort((a,b)=>b.score-a.score).slice(0,4);
    const enriched = sorted.map((s)=>{
      let bestMode = s.mode === "major" ? "Ionian (Major)" : "Aeolian (Natural Minor)";
      let best = -Infinity;
      for (const m of MODES) {
        const sc = modeFitScore(chr, NOTE_NAMES_SHARP.indexOf(s.key), m.degrees);
        if (sc > best) { best = sc; bestMode = m.name; }
      }
      return { key: s.key, mode: bestMode, score: s.score * 0.5 + best * 0.5 };
    }).sort((a,b)=>b.score-a.score);
    setKeyGuess(enriched.slice(0,3));
  }, [chroma]);

  useEffect(() => {
    if (!keyGuess.length) return;
    const top = keyGuess[0];
    const tonic = top.key;
    const isMajor = top.mode.includes("Major") || top.mode.includes("Ionian") || top.mode.includes("Mixolydian") || top.mode.includes("Lydian");

    const scaleName = isMajor ? `${tonic} major` : `${tonic} natural minor`;
    const scaleNotes = Tonal.Scale.get(scaleName).notes;

    const triads = getDiatonicTriads(tonic, isMajor);
    const chordNames = triads.map((t) => t.name);

    let nextChords: string[] = [];
    if (chord !== "–") {
      const rn = chordToRomanInKey(chord, tonic, isMajor);
      const pool = isMajor ? MAJOR_SUGGESTIONS : MINOR_SUGGESTIONS;
      const base = pool[rn.replace("°","")] || chordNames;
      nextChords = [...new Set(base)].slice(0,4).map((r)=>{
        const idx = (isMajor ? MAJOR_DEGREES : MINOR_DEGREES).findIndex((x)=> x.replace("°","") === r.replace("°",""));
        return triads[idx]?.name || r;
      });
    } else {
      nextChords = chordNames.slice(0,4);
    }

    const scales = [
      scaleName,
      isMajor ? `${tonic} pentatonic major` : `${tonic} pentatonic minor`,
      top.mode.includes("Dorian") ? `${tonic} dorian` : `${tonic} ${isMajor ? "mixolydian" : "aeolian"}`,
    ];

    let nextNotes: string[] = [];
    if (freq) {
      const m = freqToMidi(freq);
      const pc = ((m % 12) + 12) % 12;
      const tonicPC = NOTE_NAMES_SHARP.indexOf(tonic);
      const degPCs = (isMajor ? MODES[0].degrees : MODES[5].degrees).map((d) => (tonicPC + d) % 12);
      const choices = degPCs.map((p)=>({ p, dist: Math.min((p - pc + 12) % 12, (pc - p + 12) % 12) }))
        .sort((a,b)=>a.dist-b.dist).slice(0,4).map((o)=>NOTE_NAMES_SHARP[o.p]);
      nextNotes = choices;
    } else {
      nextNotes = scaleNotes.slice(0,4);
    }

    setAdvice({ chords: nextChords, scales, notes: nextNotes });
  }, [keyGuess, chord, freq]);

  const confidenceBars = (arr: { key: string; mode: string; score: number }[]) => {
    const max = Math.max(...arr.map((x) => x.score), 1e-6);
    return (
      <div className="space-y-2">
        {arr.map((k, i) => (
          <div key={i} className="grid grid-cols-5 gap-2 items-center">
            <div className="col-span-2 text-sm font-medium">{k.key} — {k.mode}</div>
            <div className="col-span-3 h-2 bg-gray-200 rounded-full overflow-hidden">
              <div className="h-2 bg-gradient-to-r from-indigo-500 to-purple-500" style={{ width: `${Math.round((k.score / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-slate-50 to-slate-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Music2 className="w-7 h-7" />
            <h1 className="text-2xl font-semibold">Live Music Coach</h1>
            <Badge className="ml-2" variant="secondary">Mic Analyzer (Beta)</Badge>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-56">
              <label className="text-xs text-gray-600">Pitch Sensitivity</label>
              <Slider defaultValue={[50]} value={[sensitivity]} onValueChange={(v) => setSensitivity(v[0])} min={0} max={100} step={1} />
            </div>
            {listening ? (
              <Button variant="destructive" onClick={stop} className="gap-2">
                <Square className="w-4 h-4" /> Stop
              </Button>
            ) : (
              <Button onClick={start} className="gap-2">
                <Mic className="w-4 h-4" /> Start Listening
              </Button>
            )}
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <Card className="md:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Gauge className="w-5 h-5"/> Live Pitch</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center space-y-4">
                <motion.div initial={{ scale: 0.9 }} animate={{ scale: listening ? 1 : 0.95 }} transition={{ type: "spring", stiffness: 120 }} className="text-5xl font-bold">
                  {note}
                </motion.div>
                <div className="text-sm text-gray-600">{freq ? `${freq.toFixed(1)} Hz` : "–"}</div>
                {freq && (<div className="text-xs text-gray-600">{cents > 0 ? "+" : ""}{cents.toFixed(1)} cents</div>)}
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Waveform className="w-5 h-5"/> Chord Detection</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center text-3xl font-semibold">{chord}</div>
              <div className="mt-4">
                <div className="grid grid-cols-12 gap-1">
                  {chroma.map((v, i) => (
                    <div key={i} className="h-12 bg-gray-200 rounded flex items-end">
                      <div className="w-full bg-indigo-500 rounded" style={{ height: `${Math.round(normalize(chroma)[i] * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-12 text-[10px] text-center text-gray-600">
                  {NOTE_NAMES_SHARP.map((n, i) => (<div key={i}>{n}</div>))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5"/> Key & Mode</CardTitle>
            </CardHeader>
            <CardContent>
              {keyGuess.length ? (confidenceBars(keyGuess)) : (<div className="text-sm text-gray-600">Play a few notes/chords to estimate key & mode…</div>)}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Sparkles className="w-5 h-5"/> Suggestions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-3 gap-6">
              <div>
                <div className="text-sm font-medium mb-2">Chords to try next</div>
                <div className="flex flex-wrap gap-2">
                  {advice.chords.map((c, i) => (<Badge key={i} variant="outline">{c}</Badge>))}
                </div>
              </div>
              <div>
                <div className="text-sm font-medium mb-2">Scales to explore</div>
                <div className="flex flex-wrap gap-2">
                  {advice.scales.map((s, i) => (<Badge key={i}>{s}</Badge>))}
                </div>
              </div>
              <div>
                <div className="text-sm font-medium mb-2">Notes that fit</div>
                <div className="flex flex-wrap gap-2">
                  {advice.notes.map((n, i) => (<Badge key={i} variant="secondary">{n}</Badge>))}
                </div>
              </div>
            </div>
            <div className="text-xs text-gray-500 mt-4">
              Tip: For polyphonic instruments (guitar/piano), hold your chord for a second to stabilize detection. For single notes, this doubles as a tuner.
            </div>
          </CardContent>
        </Card>

        <div className="text-[11px] text-gray-500 mt-2">
          Privacy: Audio stays on your device in this demo; analysis runs in your browser using Web Audio + Meyda.
        </div>
      </div>
    </div>
  );
}
