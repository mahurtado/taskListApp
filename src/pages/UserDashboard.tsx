import React, { useEffect, useState, useCallback } from "react";
import {
  collection,
  query,
  limit,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { Task, mapDocToTask, formatTaskTime } from "../types/task";
import { Plus, CheckCircle2, Clock, AlertCircle } from "lucide-react";

export const UserDashboard: React.FC = () => {
  const { currentUser, appUserId, displayName, activeDb } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskText, setTaskText] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Target user ID document key
  const targetUserId: string = appUserId || currentUser?.uid || "";
  const userFullName: string = displayName || targetUserId;

  // Single load for 10 tasks matching collection('/users/{userId}/tasks').limit(10)
  const loadRecentTasks = useCallback(async () => {
    if (!currentUser || !targetUserId) return;

    setLoading(true);
    setError(null);

    try {
      const tasksRef = collection(activeDb, "users", targetUserId, "tasks");
      const q = query(tasksRef, limit(10));
      const querySnapshot = await getDocs(q);

      const loadedTasks: Task[] = querySnapshot.docs.map((d) =>
        mapDocToTask(d.id, d.data())
      );

      // Sort client-side by createdAt descending if timestamp is present
      loadedTasks.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });

      setTasks(loadedTasks);
    } catch (err: any) {
      console.error("Error loading tasks:", err);
      setError(`Error fetching tasks: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [currentUser, targetUserId, activeDb]);

  // Initial load on mount
  useEffect(() => {
    loadRecentTasks();
  }, [loadRecentTasks]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskText.trim() || !currentUser || !targetUserId) return;

    setSubmitting(true);
    setError(null);

    try {
      const tasksColRef = collection(activeDb, "users", targetUserId, "tasks");
      await addDoc(tasksColRef, {
        text: taskText.trim(),
        createdAt: serverTimestamp(),
      });

      setTaskText("");
      await loadRecentTasks();
    } catch (err: any) {
      console.error("Failed to add task:", err);
      setError(`Failed to save task: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkAsDone = async (taskId: string) => {
    if (!targetUserId || !taskId) return;
    try {
      await deleteDoc(doc(activeDb, "users", targetUserId, "tasks", taskId));
      await loadRecentTasks();
    } catch (err: any) {
      console.error("Failed to delete task:", err);
      setError(`Failed to delete task: ${err.message}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      
      {/* Welcome Banner - User Name Only */}
      <div className="mb-8 p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 shadow-xl">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-100">
          Welcome, {userFullName} 📝
        </h1>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Add Task Input Form */}
      <form onSubmit={handleAddTask} className="mb-8">
        <div className="relative flex items-center">
          <input
            type="text"
            value={taskText}
            onChange={(e) => setTaskText(e.target.value)}
            placeholder="Type a new task and press Enter..."
            className="w-full pl-5 pr-32 py-3.5 bg-slate-900/90 border border-slate-800 focus:border-indigo-500 rounded-2xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 shadow-lg text-sm transition-all"
          />
          <button
            type="submit"
            disabled={submitting || !taskText.trim()}
            className="absolute right-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all shadow-md shadow-indigo-600/30 disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            Add Task
          </button>
        </div>
      </form>

      {/* Tasks List Container */}
      <div className="space-y-3">
        {loading ? (
          <div className="py-12 text-center">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
            <p className="text-xs text-slate-500">Loading tasks...</p>
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800/60">
            <CheckCircle2 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-300">All caught up!</h3>
            <p className="text-xs text-slate-500 mt-1">No pending tasks. Add one above to get started.</p>
          </div>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              className="group flex items-center justify-between p-4 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 transition-all shadow-sm"
            >
              <div className="flex-1 pr-4">
                <p className="text-sm font-medium text-slate-200 leading-relaxed">
                  {task.text}
                </p>
                <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-600" />
                    {formatTaskTime(task.createdAt)}
                  </span>
                </div>
              </div>

              {/* Mark as Done Button */}
              <button
                onClick={() => handleMarkAsDone(task.id)}
                title="Mark as Done"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 text-xs font-semibold transition-all shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark as Done
              </button>
            </div>
          ))
        )}
      </div>

    </div>
  );
};
