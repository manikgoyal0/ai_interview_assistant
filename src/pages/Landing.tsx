// TODO: REPLACE THIS LANDING PAGE WITH AN ELEGANT, THEMATIC, AND WELL-DESIGNED LANDING PAGE RELEVANT TO THE PROJECT
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Loader2, Pause, Play, Upload, User, Mail, Phone, Send, Clock, ListFilter } from "lucide-react";
import { toast } from "sonner";
import { motion } from "framer-motion";

export default function Landing() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="min-h-screen flex flex-col"
    >
      <div className="flex-1 container mx-auto px-4 py-8 max-w-6xl">
        <Tabs defaultValue="interviewee" className="w-full">
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="interviewee">Interviewee</TabsTrigger>
            <TabsTrigger value="interviewer">Interviewer</TabsTrigger>
          </TabsList>

          <TabsContent value="interviewee" className="mt-6">
            <IntervieweePanel />
          </TabsContent>

          <TabsContent value="interviewer" className="mt-6">
            <InterviewerPanel />
          </TabsContent>
        </Tabs>
      </div>
    </motion.div>
  );
}

function IntervieweePanel() {
  // Local session persistence
  const [sessionId, setSessionId] = useState<string>(() => {
    const saved = localStorage.getItem("sessionId");
    return saved || crypto.randomUUID();
  });
  useEffect(() => {
    localStorage.setItem("sessionId", sessionId);
  }, [sessionId]);

  // Helpers: validators
  const validateEmail = (val: string): boolean => {
    const re =
      /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
    return re.test(val.trim());
  };
  const validatePhone = (val: string): boolean => {
    // Basic: allow digits, spaces, dashes, parentheses, leading +
    const cleaned = val.replace(/[^\d]/g, "");
    return cleaned.length >= 10 && cleaned.length <= 15;
  };

  // Improved: robust best-effort resume text extraction with multiple fallbacks
  async function extractContactInfo(file: File): Promise<{ name?: string; email?: string; phone?: string }> {
    // Helpers
    const toTitleCase = (s: string) =>
      s
        .toLowerCase()
        .split(/[\s._-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    const sanitizeText = (buf: ArrayBuffer) => {
      // Decode as UTF-8 and strip non-printable chars
      const decoded = new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(buf));
      return decoded.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ");
    };
    const tryEmail = (text: string) => {
      const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      return match?.[0];
    };
    const tryPhones = (text: string) => {
      // Multiple patterns; return the first plausible one
      const patterns: RegExp[] = [
        /(\+?\d{1,3}[\s.-]?)?(\(?\d{3}\)?[\s.-]?){1}\d{3}[\s.-]?\d{4}/g, // US-like
        /\+?\d[\d\s().-]{8,}\d/g, // generic international
      ];
      for (const rx of patterns) {
        const m = text.match(rx);
        if (m && m.length) return m[0];
      }
      return undefined;
    };
    const guessNameFromLines = (lines: string[]) => {
      // Prefer a "Name:" label
      const labeled = lines.find((l) => /^name\s*[:\-]/i.test(l));
      if (labeled) return labeled.split(/[:\-]/).slice(1).join(":").trim();

      // Try first non-empty line with 2+ words and few digits
      const candidate = lines.find((l) => !/@/.test(l) && (l.match(/[A-Za-z]/g)?.length ?? 0) >= 4 && (l.match(/\d/g)?.length ?? 0) <= 1 && l.trim().split(/\s+/).length >= 2);
      if (candidate) return toTitleCase(candidate);
      return undefined;
    };
    const guessNameFromEmail = (email: string) => {
      const local = email.split("@")[0] ?? "";
      // Remove numbers if they trail, keep separators as spaces
      const cleaned = local.replace(/\d+/g, " ").replace(/[-_.]+/g, " ").trim();
      if (!cleaned) return undefined;
      return toTitleCase(cleaned);
    };
    const guessNameFromFileName = (name: string) => {
      const base = name.replace(/\.[^.]+$/, ""); // strip extension
      if (!base) return undefined;
      // Ignore generic words
      const cleaned = base.replace(/resume|cv|profile|candidate/gi, "").replace(/[-_.]+/g, " ").trim();
      if (!cleaned) return undefined;
      // If too short or mostly digits, skip
      if ((cleaned.match(/[A-Za-z]/g)?.length ?? 0) < 3) return undefined;
      return toTitleCase(cleaned);
    };

    try {
      let rawText = "";
      try {
        // Primary: File.text() for .txt/.docx (sometimes works for PDFs too)
        rawText = (await file.text()).toString();
      } catch {
        // Fallback: decode as binary
        const buf = await file.arrayBuffer();
        rawText = sanitizeText(buf);
      }

      // If it's a PDF/docx and looks garbled (very few spaces), try binary decode fallback
      if ((/pdf|word|officedocument/i.test(file.type) || /\.(pdf|docx?|rtf)$/i.test(file.name)) && (rawText.match(/\s/g)?.length ?? 0) < 10) {
        try {
          const buf = await file.arrayBuffer();
          rawText = sanitizeText(buf);
        } catch {
          // ignore, keep whatever we have
        }
      }

      const text = rawText.replace(/\s{3,}/g, " ").trim();
      const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

      const email = tryEmail(text);
      const phone = tryPhones(text);

      // Name priority: explicit lines > email local-part > file name
      let name: string | undefined = guessNameFromLines(lines);
      if (!name && email) name = guessNameFromEmail(email);
      if (!name) name = guessNameFromFileName(file.name);

      return { name, email, phone };
    } catch {
      return {};
    }
  }

  // Fetch candidate by session
  const candidate = useQuery(api.candidates.getCandidateBySession, { sessionId }) ?? null;

  const createCandidate = useMutation(api.candidates.createCandidate);
  const updateStatus = useMutation(api.candidates.updateCandidateStatus);
  const addMessage = useMutation(api.chatMessages.addMessage);
  const submitAnswer = useMutation(api.questions.submitAnswer);

  const genNext = useAction(api.ai.generateNextQuestion);
  const scoreAnswer = useAction(api.ai.scoreAnswer);
  const finalize = useAction(api.ai.finalizeCandidate);

  // Form fields
  const [name, setName] = useState<string>(() => localStorage.getItem("name") || "");
  const [email, setEmail] = useState<string>(() => localStorage.getItem("email") || "");
  const [phone, setPhone] = useState<string>(() => localStorage.getItem("phone") || "");
  useEffect(() => {
    localStorage.setItem("name", name);
  }, [name]);
  useEffect(() => {
    localStorage.setItem("email", email);
  }, [email]);
  useEffect(() => {
    localStorage.setItem("phone", phone);
  }, [phone]);

  const [resumeFile, setResumeFile] = useState<File | null>(null);

  // Try to extract info from uploaded file if fields are empty (with better UX + robust parsing)
  useEffect(() => {
    (async () => {
      if (!resumeFile) return;
      const needName = !name.trim();
      const needEmail = !email.trim();
      const needPhone = !phone.trim();
      if (!needName && !needEmail && !needPhone) return;

      const info = await extractContactInfo(resumeFile);
      let updated: string[] = [];

      if (needName && info.name) {
        setName(info.name);
        updated.push("name");
      }
      if (needEmail && info.email) {
        setEmail(info.email);
        updated.push("email");
      }
      if (needPhone && info.phone) {
        setPhone(info.phone);
        updated.push("phone");
      }

      if (updated.length > 0) {
        toast(`Extracted ${updated.join(", ")} from resume.`);
      } else {
        // Hint user about limitations with PDFs without a parser
        const typeHint = /\.(pdf)$/i.test(resumeFile.name) || /pdf/i.test(resumeFile.type) ? " PDFs" : "";
        toast(`Could not auto-extract details from${typeHint}. Please fill fields manually.`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeFile]);

  // Chat + questions
  const messages = useQuery(
    api.chatMessages.getMessagesByCandidate,
    candidate ? { candidateId: candidate._id } : ("skip" as any),
  ) as any[] | undefined;

  const questions = useQuery(
    api.questions.getQuestionsByCandidate,
    candidate ? { candidateId: candidate._id } : ("skip" as any),
  ) as any[] | undefined;

  const currentQuestion = useMemo(() => {
    if (!questions || questions.length === 0) return null;
    // Only consider unanswered questions; once all are answered, there's no current question
    const unanswered = questions.filter((q) => typeof q.answer === "undefined");
    if (unanswered.length === 0) return null;
    return unanswered.sort((a, b) => a.questionNumber - b.questionNumber)[unanswered.length - 1] ?? null;
  }, [questions]);

  // Timer (DO NOT persist across refresh to avoid "stuck" state)
  const [remaining, setRemaining] = useState<number>(0);
  const intervalRef = useRef<number | null>(null);
  const [paused, setPaused] = useState<boolean>(true);

  // Reset remaining when question changes (no localStorage persistence anymore)
  useEffect(() => {
    if (!currentQuestion) return;
    setRemaining(currentQuestion.timeLimit);
    setPaused(false);
  }, [currentQuestion?._id, currentQuestion?.timeLimit]);

  useEffect(() => {
    if (!currentQuestion) return;
    if (paused) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
      return;
    }
    if (intervalRef.current) window.clearInterval(intervalRef.current);
    intervalRef.current = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          // Auto submit
          window.clearInterval(intervalRef.current!);
          intervalRef.current = null;
          handleSubmitAnswer(true).catch(() => {});
          return 0;
        }
        return r - 1;
      });
    }, 1000) as unknown as number;
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [paused, currentQuestion?._id]);

  const [answer, setAnswer] = useState<string>("");
  useEffect(() => {
    setAnswer("");
  }, [currentQuestion?._id]);

  // Add: chat box ref for auto-scroll
  const chatBoxRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll when new messages arrive or when a new question becomes current
  useEffect(() => {
    if (!chatBoxRef.current) return;
    chatBoxRef.current.scrollTo({
      top: chatBoxRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages?.length, currentQuestion?._id]);

  const handleCreate = async () => {
    if (!name || !email || !phone) {
      toast("Please provide name, email, and phone to begin.");
      return;
    }
    if (!validateEmail(email)) {
      toast("Please enter a valid email address.");
      return;
    }
    if (!validatePhone(phone)) {
      toast("Please enter a valid phone number (10-15 digits, optional +).");
      return;
    }

    try {
      const resumeStorageId = undefined; // no upload to backend yet
      const id = await createCandidate({
        name,
        email,
        phone,
        sessionId,
        resumeStorageId,
      });
      await addMessage({
        candidateId: id,
        type: "assistant",
        content:
          "Thanks! We will start your interview. You will be asked 6 questions (2 Easy, 2 Medium, 2 Hard). Click 'Start Interview' when ready.",
      });
      toast("Profile created. You can start when ready.");
    } catch (e) {
      console.error(e);
      toast("Failed to create candidate.");
    }
  };

  const handleStart = async () => {
    if (!candidate) {
      toast("Create your profile first.");
      return;
    }
    // Prevent starting if already completed
    if (candidate.status === "completed") {
      toast("Interview already completed.");
      return;
    }
    try {
      const res = await genNext({ candidateId: candidate._id });
      if (res.done) {
        toast("Interview already completed.");
        return;
      }
      setPaused(false);
      setRemaining(res.timeLimit ?? 60);
      toast("Question generated.");
    } catch (e) {
      console.error(e);
      toast("Failed to generate question.");
    }
  };

  const handleSubmitAnswer = async (auto = false) => {
    if (!candidate || !currentQuestion) return;
    try {
      await submitAnswer({
        questionId: currentQuestion._id,
        answer: answer || (auto ? "(auto-submitted: no answer)" : ""),
        timeSpent: (currentQuestion.timeLimit ?? 0) - remaining,
        isAutoSubmitted: auto,
      });
      setPaused(true);
      await scoreAnswer({ questionId: currentQuestion._id, answer: answer || "" });
      setAnswer("");

      const nextCount = (questions?.length ?? 0) + 1;
      if (nextCount <= 6) {
        const n = await genNext({ candidateId: candidate._id });
        if (!n.done) {
          setPaused(false);
          setRemaining(n.timeLimit ?? 60);
        }
      } else {
        await finalize({ candidateId: candidate._id });
        await updateStatus({ candidateId: candidate._id, status: "completed" });
        // Update toast message to avoid mentioning summaries to the interviewee
        toast("Interview complete.");
      }
    } catch (e) {
      console.error(e);
      toast("Failed to submit/score answer.");
    }
  };

  const handlePauseResume = () => {
    if (!currentQuestion) return;
    setPaused((p) => !p);
  };

  // Add: handler to start a brand new profile/session
  const handleNewSession = () => {
    const newId = crypto.randomUUID();
    setSessionId(newId);
    localStorage.setItem("sessionId", newId);
    setName("");
    setEmail("");
    setPhone("");
    setResumeFile(null);
    // Note: candidate is derived from sessionId; switching sessionId will detach from previous candidate
    toast("New profile started. Please fill your details and save.");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="tracking-tight">Candidate Profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-2">
            <div className="relative">
              <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="relative">
              <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
              onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
            />
            <Button variant="outline" disabled>
              <Upload className="h-4 w-4 mr-2" /> Upload
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Upload optional. We'll try to extract name/email/phone if blank.
          </p>

          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!!candidate}>
              {candidate ? "Profile Created" : "Save Profile"}
            </Button>
            <Button onClick={handleStart} variant="secondary" disabled={!candidate || candidate?.status === "completed"}>
              Start Interview
            </Button>
            <Button variant="outline" onClick={handleNewSession}>
              New Profile
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-3 flex flex-col">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="tracking-tight">Interview Chat</CardTitle>
          <div className="flex items-center gap-2">
            <div className="text-sm inline-flex items-center gap-1">
              <Clock className="h-4 w-4" /> {remaining}s
            </div>
            <Button size="icon" variant="outline" onClick={handlePauseResume} disabled={!currentQuestion || candidate?.status === "completed"}>
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col gap-3">
          <div
            ref={chatBoxRef}
            className="border rounded-md p-3 h-80 overflow-y-auto"
          >
            {!candidate && (
              <div className="text-sm text-muted-foreground">Create your profile to begin.</div>
            )}
            {candidate && candidate.status === "completed" && (
              <div className="text-sm text-muted-foreground">You have completed the interview. Please contact the interviewer for results.</div>
            )}
            {candidate && messages === undefined && (
              <div className="text-sm text-muted-foreground inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading chat...
              </div>
            )}
            {candidate && messages && messages.length === 0 && (
              <div className="text-sm text-muted-foreground">Welcome! Click Start Interview when ready.</div>
            )}
            {messages && messages.map((m) => (
              <div key={m._id} className="mb-3">
                <div className="text-xs text-muted-foreground mb-1">{m.type.toUpperCase()}</div>
                <div className="text-sm">{m.content}</div>
              </div>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <Textarea
              placeholder={
                candidate?.status === "completed"
                  ? "Interview completed."
                  : currentQuestion
                  ? "Type your answer..."
                  : "Start the interview to answer questions."
              }
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={!currentQuestion || candidate?.status === "completed"}
            />
            <Button onClick={() => handleSubmitAnswer(false)} disabled={!currentQuestion || candidate?.status === "completed"}>
              <Send className="h-4 w-4 mr-2" />
              Submit
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function InterviewerPanel() {
  const candidates = useQuery(api.candidates.getAllCandidates, {});
  const [search, setSearch] = useState(() => localStorage.getItem("interviewer_search") || "");
  const [sortBy, setSortBy] = useState<"score_desc" | "recent_desc">(
    (localStorage.getItem("interviewer_sortBy") as "score_desc" | "recent_desc") || "score_desc",
  );

  useEffect(() => {
    localStorage.setItem("interviewer_search", search);
  }, [search]);
  useEffect(() => {
    localStorage.setItem("interviewer_sortBy", sortBy);
  }, [sortBy]);

  const filtered = useMemo(() => {
    const list = (candidates ?? []).filter((c) => {
      const s = search.trim().toLowerCase();
      if (!s) return true;
      return (
        c.name.toLowerCase().includes(s) ||
        (c.email ?? "").toLowerCase().includes(s) ||
        (c.phone ?? "").includes(search)
      );
    });
    if (sortBy === "score_desc") {
      return list.sort((a, b) => (b.finalScore ?? -1) - (a.finalScore ?? -1));
    }
    return list.sort((a, b) => (b._creationTime ?? 0) - (a._creationTime ?? 0));
  }, [candidates, search, sortBy]);

  const [selectedId, setSelectedId] = useState<string | null>(localStorage.getItem("interviewer_selectedId"));
  useEffect(() => {
    if (selectedId) {
      localStorage.setItem("interviewer_selectedId", selectedId);
    } else {
      localStorage.removeItem("interviewer_selectedId");
    }
  }, [selectedId]);

  const selected = (filtered ?? []).find((c) => c._id === selectedId) ?? null;

  const messages = useQuery(
    api.chatMessages.getMessagesByCandidate,
    selected ? { candidateId: selected._id } : ("skip" as any),
  ) as any[] | undefined;

  const questions = useQuery(
    api.questions.getQuestionsByCandidate,
    selected ? { candidateId: selected._id } : ("skip" as any),
  ) as any[] | undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="tracking-tight">Candidates</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <ListFilter className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search by name/email/phone" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select
              className="border rounded-md px-2 text-sm h-10"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
            >
              <option value="score_desc">Sort by Score</option>
              <option value="recent_desc">Sort by Recent</option>
            </select>
          </div>

          <div className="space-y-2 max-h-[480px] overflow-y-auto">
            {filtered === undefined && (
              <div className="text-sm text-muted-foreground inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading...
              </div>
            )}
            {filtered && filtered.length === 0 && (
              <div className="text-sm text-muted-foreground">No candidates yet.</div>
            )}
            {filtered && filtered.map((c) => (
              <button
                key={c._id}
                className={`w-full text-left border rounded-md p-3 hover:bg-accent transition ${
                  selectedId === c._id ? "bg-accent" : ""
                }`}
                onClick={() => setSelectedId(c._id)}
              >
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">{c.email} • {c.phone}</div>
                <div className="text-xs mt-1">
                  Score: {c.finalScore ?? "—"} • Status: {c.status}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle className="tracking-tight">Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!selected && <div className="text-sm text-muted-foreground">Select a candidate to view details.</div>}
          {selected && (
            <>
              <div className="border rounded-md p-3">
                <div className="font-medium">{selected.name}</div>
                <div className="text-sm text-muted-foreground">{selected.email} • {selected.phone}</div>
                <div className="text-sm mt-1">Final Score: {selected.finalScore ?? "—"}</div>
                <div className="text-sm mt-1">Summary: {selected.finalSummary ?? "—"}</div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="border rounded-md p-3">
                  <div className="font-medium mb-2">Chat History</div>
                  <div className="h-64 overflow-y-auto space-y-2">
                    {messages === undefined ? (
                      <div className="text-sm text-muted-foreground inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                      </div>
                    ) : messages?.length ? (
                      messages.map((m) => (
                        <div key={m._id}>
                          <div className="text-xs text-muted-foreground mb-1">{m.type.toUpperCase()}</div>
                          <div className="text-sm">{m.content}</div>
                        </div>
                      ))
                    ) : (
                      <div className="text-sm text-muted-foreground">No messages.</div>
                    )}
                  </div>
                </div>

                <div className="border rounded-md p-3">
                  <div className="font-medium mb-2">Questions & Scores</div>
                  <div className="h-64 overflow-y-auto space-y-2">
                    {questions === undefined ? (
                      <div className="text-sm text-muted-foreground inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                      </div>
                    ) : questions?.length ? (
                      questions
                        .sort((a, b) => a.questionNumber - b.questionNumber)
                        .map((q) => (
                          <div key={q._id} className="border rounded p-2">
                            <div className="text-sm font-medium">
                              Q{q.questionNumber} [{q.difficulty}]
                            </div>
                            <div className="text-sm">Question: {q.questionText}</div>
                            <div className="text-sm">Answer: {q.answer ?? "—"}</div>
                            <div className="text-sm">Score: {q.aiScore ?? "—"}</div>
                            <div className="text-xs text-muted-foreground">Comment: {q.aiComment ?? "—"}</div>
                          </div>
                        ))
                    ) : (
                      <div className="text-sm text-muted-foreground">No questions.</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}