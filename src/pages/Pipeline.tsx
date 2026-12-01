import VisitsSection, { visitSummary } from "@/components/pipeline/VisitsSection";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useToast, toast as topToast } from "@/hooks/use-toast";
import { PageHeader, Btn, StatusDot, Pill } from "@/components/layout/PageShell";
import { Plus, X, Phone, Mail, MapPin, LayoutGrid, List, Search, ArrowUpDown, AlertCircle, BarChart3, StickyNote, CalendarDays, Clock, Users, Settings2, Columns3, Pencil, Check, Handshake, Wrench, ArrowRight, Undo2, ChevronLeft, ChevronRight, MoveRight, Flag, CalendarClock, MoreHorizontal, BriefcaseBusiness, Receipt, Activity, UserPlus } from "lucide-react";
import { ToastAction } from "@/components/ui/toast";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { stages as seedStages, stageColors as seedStageColors, employees, type Job, type PipelineStage, type Trade } from "@/data/mockData";
import { useJobs } from "@/lib/jobsStore";
import { onJobStageChange } from "@/lib/lifecycle";
import { useStages, resolveStageName, colorToCss, getPipelines } from "@/lib/stagesStore";
import PipelineIcon from "@/components/pipeline/PipelineIcon";
import {

  planSteps,
  planProgress,
  nextStep,
  setNextStep,
  assignNextStep,
  toggleStep,
  updateStep,
  removeStep,
  addStep,
  reorderSteps,
  applyPlanPreset,
  type PlanStep,
} from "@/lib/jobPlan";


import NewJobDialog from "@/components/pipeline/NewJobDialog";
import JobFieldInput from "@/components/pipeline/JobFieldInput";
import ManageJobFieldsDialog from "@/components/pipeline/ManageJobFieldsDialog";
import ManageStagesDialog from "@/components/pipeline/ManageStagesDialog";
import { useJobFieldSchema, formatFieldValue } from "@/lib/jobFields";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import SiteVisitSection from "@/components/pipeline/SiteVisitSection";
import JobCostsCard from "@/components/pipeline/JobCostsCard";
import FieldOpportunities from "@/components/pipeline/FieldOpportunities";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";

type Channel = "email";
interface MessageTemplate {
  id: string;
  label: string;
  description: string;
  stages?: PipelineStage[];
  build: (job: Job) => { subject?: string; body: string };
}

const emailTemplates: MessageTemplate[] = [
  { id: "quote-followup", label: "Quote follow-up", description: "Detailed nudge with quote recap", stages: ["Quote sent"], build: (j) => ({ subject: `Following up on your ${j.service} quote`, body: `Hi ${j.customer.split(" ")[0]},\n\nJust circling back on the quote we sent for ${j.service} at £${j.value}. Let me know if anything in the scope needs adjusting, or if you'd like to lock in a date.\n\nThanks,\nThe team` }) },
  { id: "booking-confirm", label: "Booking confirmation", description: "Confirm scheduled work in writing", stages: ["Job booked"], build: (j) => ({ subject: `Booking confirmed — ${j.service}`, body: `Hi ${j.customer.split(" ")[0]},\n\nConfirming your booking for ${j.service} at ${j.address}. We'll be in touch the day before with an arrival window.\n\nThanks,\nThe team` }) },
  { id: "job-complete", label: "Job complete summary", description: "Recap of work done", stages: ["Completed", "In progress"], build: (j) => ({ subject: `${j.service} — work completed`, body: `Hi ${j.customer.split(" ")[0]},\n\nThe ${j.service} work is now complete. Your invoice will follow shortly. Please don't hesitate to reach out with any questions.\n\nThanks,\nThe team` }) },
  { id: "invoice-send", label: "Send invoice", description: "Attach and deliver the invoice", stages: ["Completed", "Invoiced"], build: (j) => ({ subject: `Invoice ${j.invoiceId ?? ""} for ${j.service}`.trim(), body: `Hi ${j.customer.split(" ")[0]},\n\nPlease find attached invoice ${j.invoiceId ?? "(pending)"} for £${j.value}, due within 14 days. Bank details are on the invoice.\n\nThanks,\nThe team` }) },
  { id: "payment-reminder", label: "Payment reminder", description: "Polite chase on an unpaid invoice", stages: ["Invoiced"], build: (j) => ({ subject: `Reminder: invoice ${j.invoiceId ?? ""} due`.trim(), body: `Hi ${j.customer.split(" ")[0]},\n\nA gentle reminder that invoice ${j.invoiceId ?? "(pending)"} for £${j.value} is now due. Please let us know once payment is on its way, or if you need anything resent.\n\nThanks,\nThe team` }) },
  { id: "review-request", label: "Review request", description: "Ask for a review with link", stages: ["Paid"], build: (j) => ({ subject: "How did we do?", body: `Hi ${j.customer.split(" ")[0]},\n\nThanks again for your custom on the ${j.service} job. If you have a moment, we'd really appreciate a quick Google review: [link]\n\nThanks,\nThe team` }) },
];

function sortTemplatesForJob(templates: MessageTemplate[], job: Job): MessageTemplate[] {
  return [...templates].sort((a, b) => {
    const aMatch = a.stages?.includes(job.stage) ? 0 : 1;
    const bMatch = b.stages?.includes(job.stage) ? 0 : 1;
    return aMatch - bMatch;
  });
}

type View = "board" | "list";
type SortKey = "customer" | "service" | "stage" | "value" | "daysInStage";
type SortDir = "asc" | "desc";

const seedStageTones: Partial<Record<PipelineStage, "neutral" | "success" | "warning" | "danger" | "info">> = {
  "New enquiry": "info",
  "Quote sent": "warning",
  "Job booked": "info",
  "In progress": "warning",
  Completed: "success",
  Invoiced: "warning",
  Paid: "success",
};
const stageToneFor = (s: string) => seedStageTones[s as PipelineStage] ?? "neutral";

const seedStuckThresholds: Partial<Record<PipelineStage, number>> = {
  "New enquiry": 2,
  "Quote sent": 4,
  "Job booked": 7,
  "In progress": 5,
  Completed: 2,
  Invoiced: 14,
  Paid: 999,
};
const stuckFor = (s: string) => seedStuckThresholds[s as PipelineStage] ?? 7;

const niceDate = () => new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
const todayISO = () => new Date().toISOString().slice(0, 10);

/** How the next step on a job is doing. */
type DueState = "none" | "overdue" | "today" | "later";
function dueState(job: Job): DueState {
  const step = nextStep(job);
  if (!step) return "none";
  if (!step.due) return "later";
  const t = todayISO();
  if (step.due < t) return "overdue";
  if (step.due === t) return "today";
  return "later";
}
function dueLabel(job: Job): string {
  return stepDueLabel(nextStep(job)?.due);
}
function stepDueLabel(dueISO?: string): string {
  if (!dueISO) return "no date";
  const t = todayISO();
  if (dueISO === t) return "today";
  const d = new Date(dueISO + "T00:00:00");
  const days = Math.round((d.getTime() - new Date(t + "T00:00:00").getTime()) / 86400000);
  if (days === 1) return "tomorrow";
  if (days === -1) return "1 day late";
  if (days < 0) return `${-days} days late`;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}
/** Overdue, no next step at all, or parked in a stage too long. */
function needsAttention(job: Job): boolean {
  const s = dueState(job);
  return s === "overdue" || s === "none" || job.daysInStage >= stuckFor(job.stage);
}


/** A board id, or "all" for the combined list. */
type PipelineTab = string;

export default function Pipeline() {
  const [jobListRaw, setJobListInternal] = useJobs();
  const [searchParams, setSearchParams] = useSearchParams();
  const allPipelines = getPipelines();
  const firstPipelineId = allPipelines[0]?.id ?? "sales";
  const tabParam = (searchParams.get("pipeline") ?? firstPipelineId).toLowerCase();
  const tab: PipelineTab =
    tabParam === "all" || allPipelines.some((p) => p.id === tabParam) ? tabParam : firstPipelineId;
  const activePipelineId = tab === "all" ? firstPipelineId : tab;
  const { pipelines, pipeline, stages: stageDefs, stageNames, colorFor, pipelineIdForStage: pipeFor } =
    useStages(activePipelineId);

  const setTab = (next: PipelineTab) => {
    const p = new URLSearchParams(searchParams);
    p.set("pipeline", next);
    setSearchParams(p, { replace: true });
  };

  // Resolve renamed stages, and work out which pipeline each job sits in.
  const jobList = useMemo(
    () =>
      jobListRaw.map((j) => {
        const stage = resolveStageName(j.stage) as PipelineStage;
        return { ...j, stage, pipelineId: j.pipelineId ?? pipeFor(stage) };
      }),
    [jobListRaw, stageDefs, pipelines, pipeFor],
  );
  const boardJobs = useMemo(() => jobList.filter((j) => j.pipelineId === activePipelineId), [jobList, activePipelineId]);
  const setJobList = setJobListInternal;

  const [onlyAttention, setOnlyAttention] = useState(false);
  const [onlyUnbooked, setOnlyUnbooked] = useState(false);
  const shownJobs = useMemo(
    () =>
      boardJobs
        .filter((j) => (onlyAttention ? needsAttention(j) : true))
        .filter((j) => (onlyUnbooked ? !(j.assignments ?? []).length : true)),
    [boardJobs, onlyAttention, onlyUnbooked],
  );

  const [selected, setSelected] = useState<Job | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [view, setView] = useState<View>("board");
  const [compact, setCompact] = useState(() => localStorage.getItem("pipeline-density") === "compact");
  useEffect(() => { localStorage.setItem("pipeline-density", compact ? "compact" : "comfortable"); }, [compact]);
  const [newJobOpen, setNewJobOpen] = useState(false);
  const [manageFieldsOpen, setManageFieldsOpen] = useState(false);
  const [manageStagesOpen, setManageStagesOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [schema, setSchema] = useJobFieldSchema();
  const cardFields = schema.filter((f) => f.showOnCard);

  // Keep selected drawer in sync if the underlying job changes.
  useEffect(() => {
    if (!selected) return;
    const fresh = jobList.find((j) => j.id === selected.id);
    if (fresh && fresh !== selected) setSelected(fresh);
  }, [jobList, selected]);

  // Opening a job from the Schedule page deep-links here.
  useEffect(() => {
    const jobId = searchParams.get("job");
    if (!jobId) return;
    const job = jobList.find((j) => j.id === jobId);
    if (!job) return;
    const p = new URLSearchParams(searchParams);
    p.delete("job");
    if (tab === "all" || job.pipelineId !== tab) p.set("pipeline", job.pipelineId ?? firstPipelineId);
    setSearchParams(p, { replace: true });
    setSelected(job);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, jobId: string) => {
    setDraggingId(jobId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", jobId);
  };
  const handleDragEnd = () => { setDraggingId(null); setDragOverStage(null); };
  const handleDragOver = (e: DragEvent<HTMLDivElement>, stage: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverStage !== stage) setDragOverStage(stage);
  };
  const runLifecycle = (jobId: string, newStage: string) => {
    const r = onJobStageChange(jobId, newStage);
    if (r) topToast({ title: "Automatic update", description: r.message });
  };

  const handleStageRename = (oldName: string, newName: string) => {
    setJobList((prev) =>
      prev.map((j) => (j.stage === oldName ? { ...j, stage: newName as PipelineStage } : j)),
    );
  };

  const updateJob = (id: string, patch: Partial<Job>) => {
    const prevJob = jobList.find((j) => j.id === id);
    setJobList((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
    if (selected?.id === id) setSelected((s) => (s ? { ...s, ...patch } : s));
    if (patch.stage && prevJob && prevJob.stage !== patch.stage) runLifecycle(id, patch.stage);
  };

  // ---- Moving jobs ----------------------------------------------------------
  const nameOfPipeline = (id?: string) => pipelines.find((p) => p.id === (id ?? firstPipelineId))?.name ?? "";


  /** Jobs that just arrived somewhere new, so you can spot them on the board. */
  const [recentlyMoved, setRecentlyMoved] = useState<string[]>([]);
  const flash = (id: string) => {
    setRecentlyMoved((prev) => (prev.includes(id) ? prev : [...prev, id]));
    window.setTimeout(() => setRecentlyMoved((prev) => prev.filter((x) => x !== id)), 5000);
  };
  /** Card whose "next step" editor should pop open (after a move). */
  const [nextStepFor, setNextStepFor] = useState<string | null>(null);

  type Snapshot = Pick<Job, "pipelineId" | "stage" | "daysInStage" | "milestones" | "timeline">;
  const snapshotOf = (job: Job): Snapshot => ({
    pipelineId: job.pipelineId,
    stage: job.stage,
    daysInStage: job.daysInStage,
    milestones: job.milestones,
    timeline: job.timeline,
  });

  const applyMove = (jobId: string, pipelineId: string, stage: string, note: string) => {
    const patch = (j: Job): Job => ({
      ...j,
      pipelineId,
      stage: stage as PipelineStage,
      daysInStage: 0,
      timeline: [...(j.timeline ?? []), { type: "note" as const, text: note, date: niceDate() }],
    });

    setJobList((prev) => prev.map((j) => (j.id === jobId ? patch(j) : j)));
    setSelected((s) => (s && s.id === jobId ? patch(s) : s));
  };

  const restore = (jobId: string, snap: Snapshot) => {
    const patch = (j: Job): Job => ({
      ...j,
      ...snap,
      timeline: [
        ...(snap.timeline ?? []),
        { type: "note" as const, text: "Move undone", date: niceDate() },
      ],
    });
    setJobList((prev) => prev.map((j) => (j.id === jobId ? patch(j) : j)));
    setSelected((s) => (s && s.id === jobId ? patch(s) : s));
    topToast({ title: "Put back", description: `Returned to “${snap.stage}”.` });
  };

  /**
   * The one way a job changes stage or board. Writes the timeline note, offers
   * an undo when it crosses to another board, and keeps the open panel in sync.
   */
  const moveJob = (job: Job, stage: string, pipelineId?: string, note?: string) => {
    const target = pipelineId ?? job.pipelineId ?? pipeFor(stage);
    const from = job.pipelineId ?? firstPipelineId;
    if (job.stage === stage && from === target) return;
    const snap = snapshotOf(job);
    const crossed = target !== from;
    const label = note ?? (crossed ? `Moved to ${nameOfPipeline(target)} — ${stage}` : `Moved to ${stage}`);

    applyMove(job.id, target, stage, label);
    runLifecycle(job.id, stage);

    if (crossed) {
      flash(job.id);
      topToast({
        title: `Moved to ${nameOfPipeline(target)}`,
        description: `${job.customer} is now at “${stage}”.`,
        action: (
          <ToastAction altText="Undo the move" onClick={() => restore(job.id, snap)}>
            Undo
          </ToastAction>
        ),
      });
    } else if (!nextStep(job)) {
      setNextStepFor(job.id);
    }

  };

  const stepJob = (job: Job, dir: -1 | 1) => {
    const list = pipelines.find((p) => p.id === (job.pipelineId ?? firstPipelineId))?.stages ?? [];
    const i = list.findIndex((s) => s.name === job.stage);
    const next = list[i + dir];
    if (i < 0 || !next) return;
    moveJob(job, next.name);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, stage: string) => {
    e.preventDefault();
    const jobId = e.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    setDragOverStage(null);
    if (!jobId) return;
    const job = jobList.find((j) => j.id === jobId);
    if (job) moveJob(job, stage, activePipelineId);
  };

  const counts: Record<string, number> = {
    ...Object.fromEntries(pipelines.map((p) => [p.id, jobList.filter((j) => j.pipelineId === p.id).length])),
    all: jobList.length,
  };
  const attentionCount = boardJobs.filter(needsAttention).length;


  return (
    <>
      <PageHeader
        title="Jobs & pipeline"
        description={
          tab === "all"
            ? "Every job across sales and installation, in one list"
            : view === "board"
              ? `Drag and track ${pipeline?.name.toLowerCase() ?? ""} jobs through every stage`
              : "Detailed view of every job in this pipeline"
        }
        actions={
          <>
            <Link
              to="/reporting?tab=pipeline"
              className="h-8 px-2.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5" /> Analytics
            </Link>
            {tab !== "all" && view === "board" && <DensityToggle compact={compact} onChange={setCompact} />}
            {tab !== "all" && <ViewToggle view={view} onChange={setView} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="h-8 px-2.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors border-hairline">
                  <Settings2 className="w-3.5 h-3.5" /> Settings
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  {pipeline?.name ?? "Pipeline"} setup
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setManageStagesOpen(true)} className="cursor-pointer">
                  <Columns3 className="w-3.5 h-3.5 mr-2" /> Stages
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setManageFieldsOpen(true)} className="cursor-pointer">
                  <Settings2 className="w-3.5 h-3.5 mr-2" /> Fields
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Btn variant="primary" onClick={() => setNewJobOpen(true)}><Plus className="w-3.5 h-3.5" /> New job</Btn>
          </>
        }
      />

      {/* Board switcher */}
      <div className="px-8 border-b-hairline flex items-center gap-1 overflow-x-auto">
        {pipelines.map((p) => (
          <button
            key={p.id}
            onClick={() => setTab(p.id)}
            style={tab === p.id ? { borderColor: colorToCss(p.color ?? "199 89% 48%") } : undefined}
            className={`h-9 px-3 text-sm border-b-2 -mb-px transition-colors inline-flex items-center gap-1.5 shrink-0 ${
              tab === p.id ? "text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <span style={{ color: colorToCss(p.color ?? "199 89% 48%") }}>
              <PipelineIcon icon={p.icon} className="w-3.5 h-3.5" />
            </span>
            {p.name}
            <span className="text-xs text-muted-foreground">{counts[p.id] ?? 0}</span>
          </button>
        ))}
        <button
          onClick={() => setTab("all")}
          className={`h-9 px-3 text-sm border-b-2 -mb-px transition-colors inline-flex items-center gap-1.5 ${
            tab === "all" ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <List className="w-3.5 h-3.5" /> All jobs
          <span className="text-xs text-muted-foreground">{counts.all}</span>
        </button>
        {tab !== "all" && (
          <button
            onClick={() => setOnlyUnbooked((v) => !v)}
            className={`ml-auto h-7 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border-hairline transition-colors ${
              onlyUnbooked ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Not booked
            <span className="tabular-nums">{boardJobs.filter((j) => !(j.assignments ?? []).length).length}</span>
          </button>
        )}
        {tab !== "all" && (
          <button
            onClick={() => setOnlyAttention((v) => !v)}
            className={`h-7 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border-hairline transition-colors ${
              onlyAttention
                ? "bg-[hsl(var(--destructive)/0.1)] text-[hsl(var(--destructive))]"
                : "text-muted-foreground hover:text-foreground"
            }`}
            title="Overdue, no next step, or sitting too long"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Needs attention
            <span className="tabular-nums">{attentionCount}</span>
          </button>
        )}
      </div>

      {tab === "all" && (
        <AllJobsView
          jobs={jobList}
          pipelines={pipelines}
          colorFor={colorFor}
          onSelect={setSelected}
          onOpenPipeline={(id) => setTab(id)}
        />
      )}

      {tab !== "all" && view === "board" && (
        <div className="flex-1 overflow-x-auto overflow-y-hidden">
          <div className={`flex h-full min-w-max ${compact ? "gap-2 px-6 py-4" : "gap-3 px-8 py-6"}`}>
            {stageNames.map((stage) => {
              const stageJobs = shownJobs.filter((j) => j.stage === stage);
              const total = stageJobs.reduce((s, j) => s + j.value, 0);
              const isOver = dragOverStage === stage;
              const stageColor = colorToCss(colorFor(stage));
              return (
                <div
                  key={stage}
                  className={`${compact ? "w-[212px]" : "w-[260px]"} shrink-0 flex flex-col`}
                  onDragOver={(e) => handleDragOver(e, stage)}
                  onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
                  onDrop={(e) => handleDrop(e, stage)}
                >
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <StatusDot color={stageColor} />
                    <span className="text-sm font-medium truncate">{stage}</span>
                    <span className="text-xs text-muted-foreground">{stageJobs.length}</span>
                    <span className="ml-auto text-xs text-muted-foreground tabular-nums">£{total}</span>
                  </div>
                  <div className={`flex-1 ${compact ? "space-y-1.5" : "space-y-2"} overflow-y-auto pb-4 rounded-lg transition-colors ${isOver ? "bg-surface-hover" : ""}`}>
                    {stageJobs.map((job) => compact ? (
                      <CompactCard
                        key={job.id}
                        job={job}
                        stageColor={stageColor}
                        dragging={draggingId === job.id}
                        justMoved={recentlyMoved.includes(job.id)}
                        onSelect={() => setSelected(job)}
                        onDragStart={(e) => handleDragStart(e, job.id)}
                        onDragEnd={handleDragEnd}
                      />
                    ) : (
                      <BoardCard
                        key={job.id}
                        job={job}
                        stageColor={stageColor}
                        cardFields={cardFields}
                        editing={editingCardId === job.id}
                        dragging={draggingId === job.id}
                        justMoved={recentlyMoved.includes(job.id)}
                        pipelines={pipelines}
                        colorFor={colorFor}
                        onMove={(stage, pipelineId) => moveJob(job, stage, pipelineId)}
                        onStep={(dir) => stepJob(job, dir)}
                        nextStepOpen={nextStepFor === job.id}
                        onNextStepOpenChange={(o) => setNextStepFor(o ? job.id : null)}
                        onSaveNextStep={(text, due, owner) => updateJob(job.id, setNextStep(job, text, due, owner))}
                        onAssignNextStep={(employeeId) => updateJob(job.id, assignNextStep(job, employeeId))}
                        onToggleNextStep={() => { const s = nextStep(job); if (s) updateJob(job.id, toggleStep(job, s.id)); }}
                        onStartEdit={() => setEditingCardId(job.id)}
                        onCancelEdit={() => setEditingCardId(null)}
                        onSaveEdit={(patch) => { updateJob(job.id, patch); setEditingCardId(null); }}
                        onSelect={() => setSelected(job)}
                        onDragStart={(e) => handleDragStart(e, job.id)}
                        onDragEnd={handleDragEnd}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {tab !== "all" && view === "list" && <JobsListView jobs={boardJobs} stageNames={stageNames} colorFor={colorFor} onSelect={setSelected} />}

      {tab !== "all" && view === "list" && (
        <div className="px-6 pb-6">
          <FieldOpportunities />
        </div>
      )}



      {selected && (
        <JobDrawer
          job={selected}
          stageNames={
            (pipelines.find((p) => p.id === (selected.pipelineId ?? firstPipelineId))?.stages ?? stageDefs).map(
              (s) => s.name,
            )
          }
          colorFor={colorFor}
          pipelines={pipelines}
          onMove={(stage, pipelineId) => moveJob(selected, stage, pipelineId)}
          pipelineName={pipelines.find((p) => p.id === (selected.pipelineId ?? firstPipelineId))?.name}
          pipelineIcon={pipelines.find((p) => p.id === (selected.pipelineId ?? firstPipelineId))?.icon}
          onClose={() => setSelected(null)}
          onUpdate={(patch) => {
            updateJob(selected.id, patch);
            setSelected((s) => (s ? { ...s, ...patch } : s));
          }}
        />
      )}
      <NewJobDialog
        open={newJobOpen}
        onOpenChange={setNewJobOpen}
        defaultPipelineId={activePipelineId}
        onCreate={(job) => setJobList((prev) => [job, ...prev])}
      />
      <ManageJobFieldsDialog
        open={manageFieldsOpen}
        onOpenChange={setManageFieldsOpen}
        schema={schema}
        onSave={setSchema}
      />
      <ManageStagesDialog
        open={manageStagesOpen}
        onOpenChange={setManageStagesOpen}
        pipelineId={activePipelineId}
        onRename={handleStageRename}
      />
    </>
  );
}

/** One list covering both pipelines so you can see where every job sits. */
function AllJobsView({
  jobs,
  pipelines,
  colorFor,
  onSelect,
  onOpenPipeline,
}: {
  jobs: Job[];
  pipelines: PipelineLite[];
  colorFor: (n: string) => string;
  onSelect: (j: Job) => void;
  onOpenPipeline: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = jobs.filter(
    (j) => !q || j.customer.toLowerCase().includes(q) || j.service.toLowerCase().includes(q) || j.stage.toLowerCase().includes(q),
  );

  return (
    <div className="flex-1 overflow-auto px-8 py-6">
      <div className="grid gap-3 sm:grid-cols-3 mb-5">
        {pipelines.map((p) => {
          const list = jobs.filter((j) => (j.pipelineId ?? pipelines[0]?.id) === p.id);
          return (
            <button
              key={p.id}
              onClick={() => onOpenPipeline(p.id)}
              className="text-left border-hairline rounded-lg bg-card p-3 hover:bg-surface-hover transition-colors"
            >
              <div className="text-xs text-muted-foreground">{p.name}</div>
              <div className="text-lg font-medium tabular-nums mt-0.5">
                {list.length} <span className="text-sm text-muted-foreground font-normal">jobs</span>
              </div>
              <div className="text-xs text-muted-foreground tabular-nums mt-0.5">
                £{list.reduce((s, j) => s + j.value, 0).toLocaleString()} in play
              </div>
            </button>
          );
        })}
        <div className="border-hairline rounded-lg bg-card p-3">
          <div className="text-xs text-muted-foreground">Total value</div>
          <div className="text-lg font-medium tabular-nums mt-0.5">
            £{jobs.reduce((s, j) => s + j.value, 0).toLocaleString()}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">{jobs.length} jobs in total</div>
        </div>
      </div>

      <div className="relative mb-3 w-72">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customer, service, stage…"
          className="h-8 w-full pl-8 pr-3 text-sm rounded-md border-hairline bg-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>

      <div className="border-hairline rounded-lg overflow-hidden bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-hairline bg-surface/40">
              {["Customer", "Service", "Pipeline", "Stage", "Next step", "Value", "Days here"].map((h, i) => (
                <th
                  key={h}
                  className={`font-medium text-muted-foreground text-xs uppercase tracking-wide px-3 h-9 ${i > 4 ? "text-right" : "text-left"}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-muted-foreground">No jobs match that search.</td>
              </tr>
            ) : (
              filtered.map((job) => {
                const pipe = pipelines.find((p) => p.id === (job.pipelineId ?? pipelines[0]?.id));
                return (
                  <tr
                    key={job.id}
                    onClick={() => onSelect(job)}
                    className="border-b-hairline last:border-0 hover:bg-surface-hover cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-3 font-medium">{job.customer}</td>
                    <td className="px-3 py-3 text-muted-foreground">{job.service}</td>
                    <td className="px-3 py-3">
                      <Pill tone="neutral">
                        <span style={{ color: colorToCss(pipe?.color ?? "215 16% 47%") }}>
                          <PipelineIcon icon={pipe?.icon} className="w-3 h-3" />
                        </span>
                        {pipe?.name ?? "Board"}
                      </Pill>
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1.5">
                        <StatusDot color={colorToCss(colorFor(job.stage))} />
                        {job.stage}
                      </span>
                    </td>
                    <td className="px-3 py-3 max-w-[200px]">
                      {(() => {
                        const step = nextStep(job);
                        const p = planProgress(job);
                        if (!step) return <span className="text-xs text-muted-foreground italic">Nothing set</span>;
                        return (
                          <div className="min-w-0">
                            <div className="text-xs truncate flex items-center gap-1.5">
                              <OwnerAvatar id={step.owner} size={16} />
                              <span className="truncate">{step.label}</span>
                            </div>
                            <div className={`text-[11px] mt-0.5 ${dueState(job) === "overdue" ? "text-[hsl(var(--destructive))]" : "text-muted-foreground"}`}>
                              {dueLabel(job)}
                              {p.total > 1 && ` · step ${p.done + 1} of ${p.total}`}
                            </div>
                          </div>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-3 text-right tabular-nums font-medium">£{job.value.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">{job.daysInStage}d</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}


type PipelineLite = { id: string; name: string; icon?: string; color?: string; stages: { name: string }[] };

/** Pick any stage — on this board or the other one — in a single tap. */
function MoveJobMenu({
  job,
  pipelines,
  colorFor,
  onMove,
  trigger,
  align = "start",
}: {
  job: Job;
  pipelines: PipelineLite[];
  colorFor: (n: string) => string;
  onMove: (stage: string, pipelineId: string) => void;
  trigger: React.ReactNode;
  align?: "start" | "end";
}) {
  const currentPipe = job.pipelineId ?? pipelines[0]?.id;
  const ordered = [...pipelines].sort((a, b) => (a.id === currentPipe ? -1 : b.id === currentPipe ? 1 : 0));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-60" onClick={(e) => e.stopPropagation()}>
        {ordered.map((p, idx) => (
          <div key={p.id}>
            {idx > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium inline-flex items-center gap-1.5">
              <span style={{ color: colorToCss(p.color ?? "215 16% 47%") }}>
                <PipelineIcon icon={p.icon} className="w-3 h-3" />
              </span>
              {p.name}
            </DropdownMenuLabel>
            {p.stages.map((s) => {
              const here = p.id === currentPipe && s.name === job.stage;
              return (
                <DropdownMenuItem
                  key={`${p.id}-${s.name}`}
                  disabled={here}
                  onClick={() => onMove(s.name, p.id)}
                  className="cursor-pointer gap-2"
                >
                  <StatusDot color={colorToCss(colorFor(s.name))} />
                  <span className="flex-1 truncate">{s.name}</span>
                  {here && <Check className="w-3 h-3 text-muted-foreground" />}
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The one thing to do next on a job, and when. */
function NextStepEditor({
  job,
  open,
  onOpenChange,
  onSave,
  trigger,
}: {
  job: Job;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (text: string, due?: string, owner?: string) => void;
  trigger: React.ReactNode;
}) {
  const current = nextStep(job);
  const [text, setText] = useState(current?.label ?? "");
  const [due, setDue] = useState(current?.due ?? "");
  const [owner, setOwner] = useState(current?.owner ?? "");

  useEffect(() => {
    if (open) {
      setText(current?.label ?? "");
      setDue(current?.due ?? "");
      setOwner(current?.owner ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current?.id, current?.label, current?.due, current?.owner]);


  const save = () => {
    onSave(text.trim(), due || undefined, owner || undefined);
    onOpenChange(false);
  };
  const quick = (days: number) =>
    setDue(new Date(Date.now() + days * 86400000).toISOString().slice(0, 10));

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild onClick={(e) => e.stopPropagation()}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3 space-y-2" onClick={(e) => e.stopPropagation()}>
        <div className="text-xs font-medium">Next step for {job.customer}</div>
        <Input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder="Ring to book the survey…"
          className="h-8 text-sm"
        />
        <div className="flex items-center gap-1.5">
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-8 text-xs" />
        </div>
        <Select value={owner || "none"} onValueChange={(v) => setOwner(v === "none" ? "" : v)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Not assigned" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none" className="text-xs">Not assigned</SelectItem>
            {employees.map((e) => (
              <SelectItem key={e.id} value={e.id} className="text-xs">
                {e.name} — {e.role}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex gap-1">
          {[
            { label: "Today", d: 0 },
            { label: "Tomorrow", d: 1 },
            { label: "In 3 days", d: 3 },
            { label: "Next week", d: 7 },
          ].map((o) => (
            <button
              key={o.label}
              onClick={() => quick(o.d)}
              className="h-6 px-1.5 rounded text-[11px] border-hairline text-muted-foreground hover:text-foreground hover:bg-surface-hover"
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 pt-0.5">
          <Button size="sm" className="h-7 flex-1" onClick={save}>Save</Button>
          {current && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-muted-foreground"
              onClick={() => { onSave("", undefined, undefined); onOpenChange(false); }}
            >
              Clear
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Small round avatar for whoever owns the next step. */
function OwnerAvatar({ id, size = 18 }: { id?: string; size?: number }) {
  const emp = employees.find((e) => e.id === id);
  if (!emp) return null;
  return (
    <span
      title={emp.name}
      className="rounded-full inline-flex items-center justify-center text-[9px] font-medium text-white shrink-0"
      style={{ width: size, height: size, backgroundColor: `hsl(${emp.color})` }}
    >
      {emp.initials}
    </span>
  );
}

/** One-tap assignment of the next step to a team member. */
function AssignMenu({
  job,
  onAssign,
  align = "end",
}: {
  job: Job;
  onAssign: (employeeId?: string) => void;
  align?: "start" | "end";
}) {
  const ownerId = nextStep(job)?.owner;
  const current = employees.find((e) => e.id === ownerId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
        <button
          draggable={false}
          title={current ? `Assigned to ${current.name}` : "Assign to someone"}
          className="h-6 shrink-0 rounded px-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground hover:bg-background transition-colors"
        >
          {current ? <OwnerAvatar id={current.id} /> : <UserPlus className="w-3.5 h-3.5" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-52" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-[11px] text-muted-foreground">Who is doing this?</DropdownMenuLabel>
        {employees.map((e) => (
          <DropdownMenuItem key={e.id} draggable={false} onClick={() => onAssign(e.id)} className="gap-2 text-xs cursor-pointer">
            <OwnerAvatar id={e.id} />
            <span className="flex-1 truncate">{e.name}</span>
            {ownerId === e.id && <Check className="w-3 h-3 text-muted-foreground" />}
          </DropdownMenuItem>
        ))}
        {ownerId && (

          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem draggable={false} onClick={() => onAssign(undefined)} className="text-xs cursor-pointer text-muted-foreground">
              Unassign
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BoardCard({
  job,
  stageColor,
  cardFields,
  editing,
  dragging,
  justMoved,
  pipelines,
  colorFor,
  onMove,
  onStep,
  nextStepOpen,
  onNextStepOpenChange,
  onSaveNextStep,
  onAssignNextStep,
  onToggleNextStep,

  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onSelect,
  onDragStart,
  onDragEnd,
}: {
  job: Job;
  stageColor: string;
  cardFields: ReturnType<typeof useJobFieldSchema>[0];
  editing: boolean;
  dragging: boolean;
  justMoved?: boolean;
  pipelines: PipelineLite[];
  colorFor: (n: string) => string;
  onMove: (stage: string, pipelineId: string) => void;
  onStep: (dir: -1 | 1) => void;
  nextStepOpen: boolean;
  onNextStepOpenChange: (o: boolean) => void;
  onSaveNextStep: (text: string, due?: string, owner?: string) => void;
  onAssignNextStep: (employeeId?: string) => void;
  onToggleNextStep: () => void;

  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (patch: Partial<Job>) => void;
  onSelect: () => void;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}) {

  const [customer, setCustomer] = useState(job.customer);
  const [service, setService] = useState(job.service);
  const [value, setValue] = useState<string>(String(job.value));

  useEffect(() => {
    if (editing) {
      setCustomer(job.customer);
      setService(job.service);
      setValue(String(job.value));
    }
  }, [editing, job.customer, job.service, job.value]);

  if (editing) {
    return (
      <div
        className="w-full text-left bg-card border-hairline rounded-lg p-3 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute left-0 top-0 bottom-0 w-0.5" style={{ backgroundColor: stageColor }} />
        <div className="space-y-1.5">
          <Input value={customer} onChange={(e) => setCustomer(e.target.value)} className="h-7 text-sm font-medium" placeholder="Customer" />
          <Input value={service} onChange={(e) => setService(e.target.value)} className="h-7 text-xs" placeholder="Service" />
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">£</span>
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-7 text-sm tabular-nums"
              type="number"
              inputMode="numeric"
            />
          </div>
          <div className="flex gap-1.5 pt-1">
            <Button size="sm" className="h-7 px-2 flex-1" onClick={() => onSaveEdit({ customer, service, value: parseFloat(value) || 0 })}>
              <Check className="w-3 h-3" /> Save
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={onCancelEdit}>
              <X className="w-3 h-3" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const due = dueState(job);
  const step = nextStep(job);
  const plan = planProgress(job);

  const currentPipe = job.pipelineId ?? pipelines[0]?.id;


  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      className={`group w-full text-left bg-card border-hairline rounded-lg p-3 hover:bg-surface-hover transition-all relative overflow-hidden cursor-grab active:cursor-grabbing ${dragging ? "opacity-40" : ""} ${justMoved ? "ring-1 ring-primary" : ""}`}
    >
      <div className="absolute left-0 top-0 bottom-0 w-0.5" style={{ backgroundColor: stageColor }} />
      <div className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <button
              draggable={false}
              className="p-1.5 rounded-md hover:bg-background border-hairline bg-card/80 backdrop-blur-sm"
              title="Card actions"
              aria-label="Card actions"
            >
              <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem draggable={false} onClick={() => onStep(-1)} className="text-xs gap-2 cursor-pointer">
              <ChevronLeft className="w-3.5 h-3.5" /> Move back a stage
            </DropdownMenuItem>
            <DropdownMenuItem draggable={false} onClick={() => onStep(1)} className="text-xs gap-2 cursor-pointer">
              <ChevronRight className="w-3.5 h-3.5" /> Move forward a stage
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="text-xs gap-2 cursor-pointer" draggable={false}>
                <MoveRight className="w-3.5 h-3.5" /> Move to…
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">
                {[...pipelines]
                  .sort((a, b) => (a.id === currentPipe ? -1 : b.id === currentPipe ? 1 : 0))
                  .map((p, idx) => (
                    <div key={p.id}>
                      {idx > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium inline-flex items-center gap-1.5">
                        <span style={{ color: colorToCss(p.color ?? "215 16% 47%") }}>
                          <PipelineIcon icon={p.icon} className="w-3 h-3" />
                        </span>
                        {p.name}
                      </DropdownMenuLabel>
                      {p.stages.map((s) => {
                        const here = p.id === currentPipe && s.name === job.stage;
                        return (
                          <DropdownMenuItem
                            key={`${p.id}-${s.name}`}
                            disabled={here}
                            draggable={false}
                            onClick={() => onMove(s.name, p.id)}
                            className="cursor-pointer gap-2 text-xs"
                          >
                            <StatusDot color={colorToCss(colorFor(s.name))} />
                            <span className="flex-1 truncate">{s.name}</span>
                            {here && <Check className="w-3 h-3 text-muted-foreground" />}
                          </DropdownMenuItem>
                        );
                      })}
                    </div>
                  ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem draggable={false} onClick={() => onStartEdit()} className="text-xs gap-2 cursor-pointer">
              <Pencil className="w-3.5 h-3.5" /> Quick edit
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="text-sm font-medium truncate pr-20">{job.customer}</div>
      <div className="text-xs text-muted-foreground mt-0.5 truncate">{job.service}</div>
      <div className="mt-2 flex items-center gap-1">
        {step && (
          <button
            draggable={false}
            title="Tick this step off"
            aria-label="Tick this step off"
            onClick={(e) => { e.stopPropagation(); onToggleNextStep(); }}
            className="w-4 h-4 shrink-0 rounded border-hairline bg-background hover:bg-primary/10 transition-colors"
          />
        )}
        <NextStepEditor
          job={job}
          open={nextStepOpen}
          onOpenChange={onNextStepOpenChange}
          onSave={onSaveNextStep}
          trigger={
            <button
              className={`flex-1 min-w-0 text-left text-xs inline-flex items-center gap-1.5 rounded px-1 -mx-1 py-0.5 hover:bg-background transition-colors ${
                due === "overdue"
                  ? "text-[hsl(var(--destructive))] font-medium"
                  : due === "none"
                    ? "text-muted-foreground italic"
                    : "text-foreground"
              }`}
            >
              {due === "none" ? (
                <><Flag className="w-3 h-3 shrink-0" /> Add next step</>
              ) : (
                <>
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  <span className="truncate">{step?.label}</span>
                  <span className="ml-auto shrink-0 text-[10px] whitespace-nowrap opacity-80">{dueLabel(job)}</span>
                </>
              )}
            </button>
          }
        />
        <AssignMenu job={job} onAssign={onAssignNextStep} />
      </div>
      {plan.total > 0 && (
        <div className="mt-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
            <span>{plan.done === plan.total ? "Plan complete" : `Step ${plan.done + 1} of ${plan.total}`}</span>
            <span className="tabular-nums shrink-0">{plan.done}/{plan.total}</span>
          </div>
          <div className="h-1 rounded-full bg-surface-hover overflow-hidden">
            <div className="h-full rounded-full transition-all" style={{ width: `${plan.pct}%`, backgroundColor: stageColor }} />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mt-2.5">
        <span className="text-sm font-medium tabular-nums">£{job.value}</span>
        <span className="text-xs text-muted-foreground">{job.daysInStage}d</span>
      </div>
      {cardFields.length > 0 && cardFields.some((f) => job.customFields?.[f.id] !== undefined && job.customFields?.[f.id] !== "") && (
        <div className="flex flex-wrap gap-1 mt-2">
          {cardFields.map((f) => {
            const v = job.customFields?.[f.id];
            if (v === undefined || v === "" || v === false) return null;
            return (
              <span key={f.id} className="text-[10px] px-1.5 py-0.5 rounded bg-surface-hover text-muted-foreground">
                {f.label}: <span className="text-foreground">{formatFieldValue(f, v)}</span>
              </span>
            );
          })}
        </div>
      )}
      {job.milestones && job.milestones.length > 0 && (() => {
        const done = job.milestones.filter((m) => m.done).length;
        const total = job.milestones.length;
        const pct = total ? (done / total) * 100 : 0;
        const next = job.milestones.find((m) => !m.done);
        return (
          <div className="mt-2.5">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
              <span className="truncate pr-2">{next ? `Next: ${next.label}` : "All milestones complete"}</span>
              <span className="tabular-nums shrink-0">{done}/{total}</span>
            </div>
            <div className="h-1 rounded-full bg-surface-hover overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: stageColor }} />
            </div>
          </div>
        );
      })()}
      {!(job.assignments && job.assignments.length > 0) && (
        <div className="mt-2 pt-2 border-t-hairline text-[10px] text-muted-foreground">Not booked</div>
      )}
      {job.assignments && job.assignments.length > 0 && (
        <div className="flex items-center gap-1 mt-2 pt-2 border-t-hairline">
          <Users className="w-3 h-3 text-muted-foreground" />
          <div className="flex -space-x-1">
            {job.assignments.slice(0, 3).map((a, i) => {
              const emp = employees.find((e) => e.id === a.employeeId);
              if (!emp) return null;
              return (
                <span
                  key={i}
                  title={emp.name}
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[8px] font-medium text-white border border-card"
                  style={{ backgroundColor: `hsl(${emp.color})` }}
                >
                  {emp.initials}
                </span>
              );
            })}
          </div>
          <span className="text-[10px] text-muted-foreground tabular-nums ml-auto inline-flex items-center gap-0.5">
            <Clock className="w-2.5 h-2.5" />
            {visitSummary(job)}
          </span>
        </div>
      )}
    </div>

  );
}

function DensityToggle({ compact, onChange }: { compact: boolean; onChange: (v: boolean) => void }) {
  const b = (on: boolean) => `h-7 px-2.5 rounded-[5px] text-xs font-medium transition-colors ${on ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <div className="inline-flex h-8 rounded-md border-hairline bg-background p-0.5">
      <button onClick={() => onChange(false)} className={b(!compact)}>Comfortable</button>
      <button onClick={() => onChange(true)} className={b(compact)}>Compact</button>
    </div>
  );
}

function shortMoney(v: number) {
  return v >= 1000 ? `£${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : `£${v}`;
}

/** Dense ~70px card: who, what, where, how long, booked. Everything else lives in the drawer. */
function CompactCard({ job, stageColor, dragging, justMoved, onSelect, onDragStart, onDragEnd }: {
  job: Job; stageColor: string; dragging: boolean; justMoved?: boolean;
  onSelect: () => void; onDragStart: (e: DragEvent<HTMLDivElement>) => void; onDragEnd: () => void;
}) {
  const booked = (job.assignments ?? []).length > 0;
  const stuck = job.daysInStage >= stuckFor(job.stage);
  const due = dueState(job);
  const district = (job.postcode ?? "").trim().split(" ")[0].toUpperCase();
  const first = (job.assignments ?? [])[0];
  const emp = first ? employees.find((e) => e.id === first.employeeId) : undefined;
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      className={`relative overflow-hidden cursor-pointer bg-card border-hairline rounded-md pl-2.5 pr-2 py-1.5 hover:bg-surface-hover transition-colors ${dragging ? "opacity-40" : ""} ${justMoved ? "ring-1 ring-primary/40" : ""}`}
    >
      <div className="absolute left-0 top-0 bottom-0 w-0.5" style={{ backgroundColor: stageColor }} />
      <div className="flex items-center gap-1.5">
        {(due === "overdue" || stuck) && <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-[hsl(var(--destructive))]" title={due === "overdue" ? "Next step overdue" : "Sitting too long"} />}
        <span className="text-[13px] font-medium truncate">{job.customer}</span>
        <span className="ml-auto text-xs tabular-nums font-medium shrink-0">{shortMoney(job.value)}</span>
      </div>
      <div className="text-[11px] text-muted-foreground truncate">{job.service}</div>
      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-muted-foreground tabular-nums">
        {district && <span className="px-1 rounded bg-muted">{district}</span>}
        <span className={stuck ? "text-[hsl(var(--destructive))] font-medium" : ""}>{job.daysInStage}d</span>
        <span className="ml-auto inline-flex items-center gap-1 truncate">
          {booked ? (<><CalendarDays className="w-3 h-3" />{emp ? emp.name.split(" ")[0] : "Booked"}</>) : "Not booked"}
        </span>
      </div>
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="inline-flex h-8 rounded-md border-hairline bg-background p-0.5">
      <button onClick={() => onChange("board")} className={`h-7 px-2.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${view === "board" ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
        <LayoutGrid className="w-3.5 h-3.5" /> Board
      </button>
      <button onClick={() => onChange("list")} className={`h-7 px-2.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${view === "list" ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
        <List className="w-3.5 h-3.5" /> List
      </button>
    </div>
  );
}

function getLastContact(job: Job): { type: "email" | "note"; text: string; date: string } | null {
  if (!job.timeline || job.timeline.length === 0) return null;
  return job.timeline[job.timeline.length - 1];
}

const channelMeta: Record<"email" | "note", { label: string; Icon: typeof Mail }> = {
  email: { label: "Email", Icon: Mail },
  note: { label: "Note", Icon: StickyNote },
};

function JobsListView({
  jobs,
  stageNames,
  colorFor,
  onSelect,
}: {
  jobs: Job[];
  stageNames: string[];
  colorFor: (name: string) => string;
  onSelect: (j: Job) => void;
}) {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("All");
  const [onlyStuck, setOnlyStuck] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("daysInStage");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const handleTemplateSend = (job: Job, channel: Channel, template: MessageTemplate) => {
    const built = template.build(job);
    toast({
      title: `Email drafted: ${template.label}`,
      description: built.subject ? `To ${job.customer} — "${built.subject}"` : `To ${job.customer} — ${built.body.slice(0, 80)}${built.body.length > 80 ? "…" : ""}`,
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs
      .filter((j) => (stageFilter === "All" ? true : j.stage === stageFilter))
      .filter((j) => (onlyStuck ? needsAttention(j) : true))
      .filter((j) =>
        q
          ? j.customer.toLowerCase().includes(q) || j.service.toLowerCase().includes(q) || j.address.toLowerCase().includes(q) || (j.invoiceId ?? "").toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => {
        const dir = sortDir === "asc" ? 1 : -1;
        const av = a[sortKey];
        const bv = b[sortKey];
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
        return String(av).localeCompare(String(bv)) * dir;
      });
  }, [jobs, query, stageFilter, onlyStuck, sortKey, sortDir]);

  const totalValue = filtered.reduce((s, j) => s + j.value, 0);
  const stuckCount = filtered.filter(needsAttention).length;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <div className="flex-1 overflow-auto px-8 py-6">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customer, service, address…"
            className="h-8 w-72 pl-8 pr-3 text-sm rounded-md border-hairline bg-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-1 ml-1 flex-wrap">
          <FilterChip active={stageFilter === "All"} onClick={() => setStageFilter("All")}>
            All <span className="text-muted-foreground ml-1">{jobs.length}</span>
          </FilterChip>
          {stageNames.map((s) => {
            const count = jobs.filter((j) => j.stage === s).length;
            return (
              <FilterChip key={s} active={stageFilter === s} onClick={() => setStageFilter(s)}>
                <StatusDot color={colorToCss(colorFor(s))} />
                <span className="ml-1.5">{s}</span>
                <span className="text-muted-foreground ml-1">{count}</span>
              </FilterChip>
            );
          })}
        </div>

        <button
          onClick={() => setOnlyStuck((v) => !v)}
          className={`h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border-hairline transition-colors ${onlyStuck ? "bg-[hsl(var(--destructive)/0.1)] text-[hsl(var(--destructive))]" : "bg-background text-muted-foreground hover:text-foreground"}`}
        >
          <AlertCircle className="w-3.5 h-3.5" /> Needs attention
        </button>

        <div className="ml-auto text-xs text-muted-foreground tabular-nums">
          {filtered.length} jobs · £{totalValue.toLocaleString()} total
          {stuckCount > 0 && <span className="ml-2 text-[hsl(var(--destructive))]">· {stuckCount} need attention</span>}
        </div>
      </div>

      <div className="border-hairline rounded-lg overflow-hidden bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-hairline bg-surface/40">
              <SortableTh label="Customer" col="customer" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
              <SortableTh label="Service" col="service" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
              <SortableTh label="Stage" col="stage" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
              <SortableTh label="Value" col="value" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
              <SortableTh label="Days" col="daysInStage" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
              <th className="text-left font-medium text-muted-foreground text-xs uppercase tracking-wide px-3 h-9">Last contact</th>
              <th className="text-left font-medium text-muted-foreground text-xs uppercase tracking-wide px-3 h-9">Invoice</th>
              <th className="text-right font-medium text-muted-foreground text-xs uppercase tracking-wide px-3 h-9 w-px whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted-foreground">No jobs match these filters.</td>
              </tr>
            ) : (
              filtered.map((job) => {
                const stuck = job.daysInStage >= stuckFor(job.stage);
                const last = getLastContact(job);
                const ChannelIcon = last ? channelMeta[last.type].Icon : null;
                return (
                  <tr key={job.id} onClick={() => onSelect(job)} className="border-b-hairline last:border-0 hover:bg-surface-hover cursor-pointer transition-colors group">
                    <td className="px-3 py-3 font-medium">{job.customer}</td>
                    <td className="px-3 py-3 text-muted-foreground">{job.service}</td>
                    <td className="px-3 py-3">
                      <Pill tone={stageToneFor(job.stage)}>
                        <StatusDot color={colorToCss(colorFor(job.stage))} />
                        {job.stage}
                      </Pill>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-medium">£{job.value.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <span className={stuck ? "text-[hsl(var(--destructive))] font-medium" : "text-muted-foreground"}>{job.daysInStage}d</span>
                    </td>
                    <td className="px-3 py-3 max-w-[280px]">
                      {last && ChannelIcon ? (
                        <div className="flex items-start gap-2 min-w-0">
                          <ChannelIcon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <div className="text-foreground text-xs truncate">{last.text}</div>
                            <div className="text-[11px] text-muted-foreground mt-0.5">{channelMeta[last.type].label} · {last.date}</div>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">No contact yet</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground tabular-nums">{job.invoiceId ?? "—"}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <TemplateMenu channel="email" job={job} icon={<Mail className="w-3.5 h-3.5" />} label="Send email" onSend={handleTemplateSend} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TemplateMenu({ channel, job, icon, label, onSend }: { channel: Channel; job: Job; icon: React.ReactNode; label: string; onSend: (job: Job, channel: Channel, template: MessageTemplate) => void; }) {
  const ordered = sortTemplatesForJob(emailTemplates, job);
  const suggested = ordered.filter((t) => t.stages?.includes(job.stage));
  const others = ordered.filter((t) => !t.stages?.includes(job.stage));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button onClick={(e) => e.stopPropagation()} title={label} aria-label={label} className="w-7 h-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background border-hairline transition-colors">
          {icon}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Email templates</DropdownMenuLabel>
        {suggested.length > 0 && (
          <>
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium pt-0">Suggested for {job.stage}</DropdownMenuLabel>
            {suggested.map((t) => (
              <TemplateItem key={t.id} template={t} onSelect={() => onSend(job, channel, t)} />
            ))}
            {others.length > 0 && <DropdownMenuSeparator />}
          </>
        )}
        {others.map((t) => (
          <TemplateItem key={t.id} template={t} onSelect={() => onSend(job, channel, t)} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TemplateItem({ template, onSelect }: { template: MessageTemplate; onSelect: () => void }) {
  return (
    <DropdownMenuItem onClick={onSelect} className="flex flex-col items-start gap-0.5 py-2 cursor-pointer">
      <div className="text-sm font-medium">{template.label}</div>
      <div className="text-xs text-muted-foreground">{template.description}</div>
    </DropdownMenuItem>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center transition-colors ${active ? "bg-surface-hover text-foreground border-hairline" : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"}`}>
      {children}
    </button>
  );
}

function SortableTh({ label, col, sortKey, sortDir, onClick, align = "left" }: { label: string; col: SortKey; sortKey: SortKey; sortDir: SortDir; onClick: (k: SortKey) => void; align?: "left" | "right"; }) {
  const active = sortKey === col;
  return (
    <th className={`font-medium text-muted-foreground text-xs uppercase tracking-wide px-3 h-9 ${align === "right" ? "text-right" : "text-left"}`}>
      <button onClick={() => onClick(col)} className={`inline-flex items-center gap-1 hover:text-foreground transition-colors ${active ? "text-foreground" : ""}`}>
        {label}
        <ArrowUpDown className={`w-3 h-3 ${active ? "opacity-100" : "opacity-40"}`} />
        {active && <span className="text-[10px] ml-0.5">{sortDir === "asc" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}

const TRADES: Trade[] = ["Plumbing", "Electrical", "Window cleaning", "Landscaping", "General"];

function JobDrawer({
  job,
  stageNames,
  colorFor,
  pipelines,
  onMove,
  pipelineName,
  pipelineIcon,
  onClose,
  onUpdate,
}: {
  job: Job;
  stageNames: string[];
  colorFor: (n: string) => string;
  pipelines: PipelineLite[];
  onMove: (stage: string, pipelineId: string) => void;
  pipelineName?: string;
  pipelineIcon?: string;
  onClose: () => void;
  onUpdate: (patch: Partial<Job>) => void;
}) {
  const [schema] = useJobFieldSchema();
  const [nextStepOpen, setNextStepOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<"overview" | "details" | "costs" | "activity">("overview");
  const due = dueState(job);
  const step = nextStep(job);
  const plan = planProgress(job);

  const setFieldValue = (fieldId: string, value: string | number | boolean) => {
    const next = { ...(job.customFields ?? {}), [fieldId]: value };
    onUpdate({ customFields: next });
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/25 z-40 animate-fade-in" onClick={onClose} />
      <aside className="fixed top-0 right-0 h-screen w-full sm:w-[560px] bg-background border-l-hairline z-50 flex flex-col animate-slide-in-right">
        <header className="px-5 pt-5 pb-4 border-b-hairline shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <InlineEdit
                value={job.customer}
                onSave={(value) => onUpdate({ customer: value })}
                displayClassName="font-heading text-xl font-semibold leading-tight"
                inputClassName="h-9 font-heading text-lg font-semibold"
                placeholder="Customer name"
              />
              <InlineEdit
                value={job.service}
                onSave={(value) => onUpdate({ service: value })}
                displayClassName="mt-0.5 text-sm text-muted-foreground"
                placeholder="Service / job description"
              />
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8 shrink-0" aria-label="Close job">
              <X className="w-4 h-4" strokeWidth={1.75} />
            </Button>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
            {pipelineName && (
              <Pill tone="neutral">
                <PipelineIcon icon={pipelineIcon} className="w-3 h-3" />
                {pipelineName}
              </Pill>
            )}
            <MoveJobMenu
              job={job}
              pipelines={pipelines}
              colorFor={colorFor}
              onMove={onMove}
              trigger={
                <Button variant="outline" className="h-8 px-2.5 gap-2 text-xs max-w-[190px]">
                  <StatusDot color={colorToCss(colorFor(job.stage))} />
                  <span className="truncate max-w-[150px]">{job.stage}</span>
                  <MoveRight className="w-3.5 h-3.5 text-muted-foreground" />
                </Button>
              }
            />
            </div>
            <NextStepEditor
              job={job}
              open={nextStepOpen}
              onOpenChange={setNextStepOpen}
              onSave={(text, dueDate, owner) => onUpdate(setNextStep(job, text, dueDate, owner))}
              trigger={
                <Button className="h-8 px-3 gap-1.5 text-xs shrink-0">
                  <Flag className="w-3.5 h-3.5" />
                  {due === "none" ? "Add next step" : dueLabel(job)}
                </Button>
              }
            />
          </div>
        </header>

        <div className="px-5 py-3 border-b-hairline bg-surface flex items-center gap-2">
          {step ? (
            <button
              type="button"
              title="Tick this step off"
              aria-label="Tick this step off"
              onClick={() => onUpdate(toggleStep(job, step.id))}
              className="w-4 h-4 shrink-0 rounded border-hairline bg-background hover:bg-primary/10 transition-colors"
            />
          ) : (
            <CalendarClock className="w-4 h-4 shrink-0 text-primary" />
          )}
          <span className={`text-sm flex-1 truncate ${!step ? "text-muted-foreground italic" : due === "overdue" ? "text-destructive font-medium" : "font-medium"}`}>
            {step?.label || "No next step set"}
          </span>
          {step && <span className="text-xs text-muted-foreground shrink-0">{dueLabel(job)}</span>}
          <AssignMenu job={job} onAssign={(employeeId) => onUpdate(assignNextStep(job, employeeId))} />

        </div>



        <nav className="grid grid-cols-4 border-b-hairline px-5 shrink-0" aria-label="Job sections">
          {([
            ["overview", "Overview", BriefcaseBusiness],
            ["details", "Details", StickyNote],
            ["costs", "Costs", Receipt],
            ["activity", "Activity", Activity],
          ] as const).map(([id, label, Icon]) => (
            <Button
              key={id}
              variant="ghost"
              onClick={() => setActivePanel(id)}
              className={`h-11 rounded-none gap-1.5 border-b-2 text-xs ${activePanel === id ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </Button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto bg-surface/50">
          {activePanel === "overview" && (
            <div className="p-5 space-y-6 animate-fade-in">
              <Section title="Essential information">
                <div className="divide-y divide-border rounded-lg border-hairline bg-background">
                  <OverviewRow icon={<MapPin className="w-4 h-4" />} label="Address" value={[job.address, job.postcode].filter(Boolean).join(", ") || "Not added"} />
                  <OverviewRow icon={<Wrench className="w-4 h-4" />} label="Trade" value={job.trade ?? "General"} />
                  <OverviewRow icon={<Clock className="w-4 h-4" />} label="Estimated time" value={job.estimatedHours ? `${job.estimatedHours} hours` : "Not estimated"} />
                </div>
              </Section>

              <Section title="Visits">
                <VisitsSection job={job} onUpdate={onUpdate} />
              </Section>

              <Section title="Job plan">
                <button type="button" onClick={() => setActivePanel("details")} className="w-full rounded-lg border-hairline bg-background p-3 text-left hover:bg-surface-hover transition-colors">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium truncate pr-2">{step ? `Next: ${step.label}` : plan.total ? "Every step is done" : "No steps yet"}</span>
                    <span className="text-muted-foreground tabular-nums shrink-0">{plan.total ? `${plan.done}/${plan.total}` : "Add steps"}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-hover overflow-hidden">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${plan.pct}%` }} />
                  </div>
                </button>
              </Section>


              <Section title="Latest note">
                <button type="button" onClick={() => setActivePanel("activity")} className="w-full rounded-lg border-hairline bg-background p-3 text-left hover:bg-surface-hover transition-colors">
                  <p className={`text-sm ${job.notes ? "text-foreground" : "text-muted-foreground italic"}`}>{job.notes || "No job notes yet."}</p>
                  <span className="mt-2 inline-flex text-xs font-medium text-primary">Open activity</span>
                </button>
              </Section>

              <Section title="Site visit">
                <button type="button" onClick={() => setActivePanel("details")} className="w-full flex items-center justify-between rounded-lg border-hairline bg-background px-3 py-2.5 text-sm hover:bg-surface-hover transition-colors">
                  <span className="text-muted-foreground">Survey answers, photos and field updates</span>
                  <span className="font-medium text-primary">View</span>
                </button>
              </Section>
            </div>
          )}

          {activePanel === "details" && (
            <div className="p-5 space-y-6 animate-fade-in">
            <Section title="Job details">
            <div className="space-y-2 text-sm">
              <FieldRow label="Trade">
                <Select value={job.trade ?? "General"} onValueChange={(v) => onUpdate({ trade: v as Trade })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TRADES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Est. hours">
                <Input
                  type="number"
                  value={job.estimatedHours ?? 0}
                  onChange={(e) => onUpdate({ estimatedHours: parseFloat(e.target.value) || 0 })}
                  className="h-8 tabular-nums"
                />
              </FieldRow>
              <FieldRow label="Address">
                <Input value={job.address} onChange={(e) => onUpdate({ address: e.target.value })} className="h-8" />
              </FieldRow>
              <FieldRow label="Postcode">
                <Input value={job.postcode ?? ""} onChange={(e) => onUpdate({ postcode: e.target.value })} className="h-8" />
              </FieldRow>
            </div>
          </Section>

          <JobPlanSection job={job} onUpdate={onUpdate} colorFor={colorFor} />

          {schema.length > 0 && (
            <Section title="Custom fields">
              <div className="space-y-2">
                {schema.map((f) => (
                  <div key={f.id} className="grid grid-cols-[120px_1fr] items-center gap-2 text-sm">
                    <span className="text-xs text-muted-foreground">{f.label}</span>
                    <JobFieldInput
                      field={f}
                      value={job.customFields?.[f.id]}
                      onChange={(v) => v !== undefined && setFieldValue(f.id, v as string | number | boolean)}
                    />
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Site visit">
            <SiteVisitSection jobId={job.id} />
          </Section>
            </div>
          )}

          {activePanel === "costs" && (
            <div className="p-5 animate-fade-in">
          <Section title="Quote, costs & materials">
            <JobCostsCard jobId={job.id} jobValue={job.value} />
          </Section>
            </div>
          )}

          {activePanel === "activity" && (
            <div className="p-5 space-y-6 animate-fade-in">
          <Section title="Job notes">
            <Textarea
              value={job.notes}
              onChange={(e) => onUpdate({ notes: e.target.value })}
              rows={4}
              placeholder="Add notes about this job…"
            />
          </Section>
          <Section title="Communication">
            {job.timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">No messages yet.</p>
            ) : (
              <div className="space-y-2">
                {job.timeline.map((t, i) => (
                  <div key={i} className="flex gap-2.5 text-sm">
                    <span className="text-xs text-muted-foreground w-12 shrink-0 mt-0.5">{t.date}</span>
                    <span className="text-xs uppercase text-muted-foreground w-10 shrink-0 mt-0.5">{t.type}</span>
                    <span className="text-foreground">{t.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function OverviewRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="grid grid-cols-[20px_100px_1fr] items-start gap-2 px-3 py-3 text-sm">
      <span className="text-primary mt-0.5">{icon}</span>
      <span className="text-xs text-muted-foreground mt-0.5">{label}</span>
      <span className="font-medium text-right break-words">{value}</span>
    </div>
  );
}

function InlineEdit({
  value,
  onSave,
  displayClassName,
  inputClassName,
  placeholder,
}: {
  value: string;
  onSave: (v: string) => void;
  displayClassName?: string;
  inputClassName?: string;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        className={`block w-full text-left rounded px-1 -mx-1 hover:bg-surface-hover transition-colors ${displayClassName ?? ""}`}
        title="Click to edit"
      >
        {value || <span className="italic text-muted-foreground">{placeholder ?? "Click to edit"}</span>}
      </button>
    );
  }
  return (
    <Input
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { onSave(draft); setEditing(false); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") { onSave(draft); setEditing(false); }
        if (e.key === "Escape") { setDraft(value); setEditing(false); }
      }}
      className={inputClassName}
      placeholder={placeholder}
    />
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">{title}</div>
      {children}
    </div>
  );
}

/** The job plan: every step, its date and who's doing it. First unticked = next step. */
function JobPlanSection({
  job,
  onUpdate,
  colorFor,
}: {
  job: Job;
  onUpdate: (patch: Partial<Job>) => void;
  colorFor: (n: string) => string;
}) {
  const [draft, setDraft] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const { steps, done, total, pct } = planProgress(job);
  const next = steps.find((s) => !s.done);
  const stageColor = colorToCss(colorFor(job.stage));

  const add = () => {
    if (!draft.trim()) return;
    onUpdate(addStep(job, draft));
    setDraft("");
  };

  return (
    <Section title="Job plan">
      {total > 0 && (
        <div className="mb-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>{done} of {total} done</span>
            <span className="tabular-nums">{Math.round(pct)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-hover overflow-hidden">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: stageColor }} />
          </div>
        </div>
      )}

      {total === 0 ? (
        <div className="text-xs text-muted-foreground mb-3">
          No steps yet. Add what needs doing, or start from a list:
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button onClick={() => onUpdate(applyPlanPreset(["Site visit", "Quote sent", "Materials ordered", "Work scheduled", "Job complete"]))} className="text-[11px] px-2 py-1 rounded border-hairline hover:bg-surface-hover">Standard job</button>
            <button onClick={() => onUpdate(applyPlanPreset(["Survey", "Design approved", "Install day 1", "Install day 2", "Snagging"]))} className="text-[11px] px-2 py-1 rounded border-hairline hover:bg-surface-hover">Install</button>
            <button onClick={() => onUpdate(applyPlanPreset(["Arrived on site", "Work in progress", "Cleared up", "Customer sign-off"]))} className="text-[11px] px-2 py-1 rounded border-hairline hover:bg-surface-hover">Quick visit</button>
          </div>
        </div>
      ) : (
        <ul className="space-y-1.5 mb-3">
          {steps.map((s) => (
            <PlanRow
              key={s.id}
              step={s}
              isNext={next?.id === s.id}
              dragging={dragId === s.id}
              onDragStart={() => setDragId(s.id)}
              onDragEnd={() => setDragId(null)}
              onDropOn={() => {
                if (dragId && dragId !== s.id) onUpdate(reorderSteps(job, dragId, s.id));
                setDragId(null);
              }}
              onToggle={() => onUpdate(toggleStep(job, s.id))}
              onChange={(change) => onUpdate(updateStep(job, s.id, change))}
              onRemove={() => onUpdate(removeStep(job, s.id))}
            />
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder="Add a step…"
          className="h-8"
        />
        <Button size="sm" variant="outline" className="h-8" onClick={add}>Add</Button>
      </div>
    </Section>
  );
}

function PlanRow({
  step,
  isNext,
  dragging,
  onDragStart,
  onDragEnd,
  onDropOn,
  onToggle,
  onChange,
  onRemove,
}: {
  step: PlanStep;
  isNext: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropOn: () => void;
  onToggle: () => void;
  onChange: (change: Partial<PlanStep>) => void;
  onRemove: () => void;
}) {
  const overdue = !step.done && step.due && step.due < todayISO();
  return (
    <li
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDropOn}
      className={`group rounded-lg border-hairline px-2.5 py-2 ${isNext ? "bg-background" : "bg-surface"} ${dragging ? "opacity-40" : ""}`}
    >
      <div className="flex items-center gap-2">
        <button
          onClick={onToggle}
          className={`w-4 h-4 rounded border-hairline flex items-center justify-center shrink-0 ${step.done ? "bg-foreground text-background" : "bg-background"}`}
          aria-label={step.done ? "Mark not done" : "Mark done"}
        >
          {step.done && <Check className="w-3 h-3" strokeWidth={3} />}
        </button>
        <input
          value={step.label}
          onChange={(e) => onChange({ label: e.target.value })}
          className={`flex-1 min-w-0 bg-transparent text-sm outline-none ${step.done ? "line-through text-muted-foreground" : ""}`}
        />
        {isNext && <Pill tone="info">Next</Pill>}
        <button
          onClick={onRemove}
          className="opacity-0 group-hover:opacity-100 transition-opacity w-5 h-5 rounded flex items-center justify-center hover:bg-surface-hover shrink-0"
          aria-label="Remove step"
        >
          <X className="w-3 h-3 text-muted-foreground" />
        </button>
      </div>
      <div className="flex items-center gap-2 mt-1.5 pl-6">
        <Input
          type="date"
          value={step.due ?? ""}
          onChange={(e) => onChange({ due: e.target.value || undefined })}
          className={`h-7 w-[140px] text-xs ${overdue ? "text-[hsl(var(--destructive))]" : ""}`}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="h-7 px-2 rounded-lg border-hairline bg-background inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
              title="Who is doing this?"
            >
              {step.owner ? <OwnerAvatar id={step.owner} size={16} /> : <UserPlus className="w-3.5 h-3.5" />}
              <span className="truncate max-w-[90px]">
                {employees.find((e) => e.id === step.owner)?.name ?? "Assign"}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {employees.map((e) => (
              <DropdownMenuItem key={e.id} onClick={() => onChange({ owner: e.id })} className="gap-2 text-xs cursor-pointer">
                <OwnerAvatar id={e.id} />
                <span className="flex-1 truncate">{e.name}</span>
                {step.owner === e.id && <Check className="w-3 h-3 text-muted-foreground" />}
              </DropdownMenuItem>
            ))}
            {step.owner && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onChange({ owner: undefined })} className="text-xs cursor-pointer text-muted-foreground">
                  Unassign
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {step.due && !step.done && (
          <span className={`text-[11px] ${overdue ? "text-[hsl(var(--destructive))]" : "text-muted-foreground"}`}>
            {stepDueLabel(step.due)}
          </span>
        )}
      </div>
    </li>
  );
}




// Re-export seed defaults so other modules can still import if needed.
export { seedStages, seedStageColors };
