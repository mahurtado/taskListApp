import React, { useEffect, useState, useCallback } from "react";
import {
  collection,
  collectionGroup,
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
import {
  Plus,
  Clock,
  AlertCircle,
  Search,
  Calendar,
  User,
  Trash2,
  MessageSquare,
  ShieldCheck,
  Filter
} from "lucide-react";

interface SearchTaskItem {
  task: Task;
  userId: string;
}

export const AdminDashboard: React.FC = () => {
  const { currentUser, appUserId, displayName, activeDb } = useAuth();
  
  // Own personal tasks state
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [myTaskText, setMyTaskText] = useState("");
  const [myTasksLoading, setMyTasksLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Global search form state
  const [searchUserId, setSearchUserId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchResults, setSearchResults] = useState<SearchTaskItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchExecuted, setSearchExecuted] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const targetUserId: string = appUserId || currentUser?.uid || "";
  const userFullName: string = displayName || targetUserId;

  // 1. Load Admin's own personal 10 recent messages/tasks
  const loadMyTasks = useCallback(async () => {
    if (!currentUser || !targetUserId) return;

    setMyTasksLoading(true);
    setError(null);

    try {
      const tasksRef = collection(activeDb, "users", targetUserId, "tasks");
      const q = query(tasksRef, limit(10));
      const querySnapshot = await getDocs(q);

      const loadedTasks: Task[] = querySnapshot.docs.map((d) =>
        mapDocToTask(d.id, d.data())
      );

      loadedTasks.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });

      setMyTasks(loadedTasks);
    } catch (err: any) {
      console.error("Error loading my tasks:", err);
      setError(`Error fetching personal tasks: ${err.message}`);
    } finally {
      setMyTasksLoading(false);
    }
  }, [currentUser, targetUserId, activeDb]);

  // Initial load on mount
  useEffect(() => {
    loadMyTasks();
  }, [loadMyTasks]);

  // Handle sending own personal task/message
  const handleAddMyTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myTaskText.trim() || !currentUser || !targetUserId) return;

    setSubmitting(true);
    setError(null);

    try {
      const tasksColRef = collection(activeDb, "users", targetUserId, "tasks");
      await addDoc(tasksColRef, {
        text: myTaskText.trim(),
        createdAt: serverTimestamp(),
      });

      setMyTaskText("");
      await loadMyTasks();
    } catch (err: any) {
      console.error("Failed to add task:", err);
      setError(`Failed to save task: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle deleting own personal task
  const handleDeleteMyTask = async (taskId: string) => {
    if (!targetUserId || !taskId) return;
    try {
      await deleteDoc(doc(activeDb, "users", targetUserId, "tasks", taskId));
      await loadMyTasks();
    } catch (err: any) {
      console.error("Failed to delete task:", err);
      setError(`Failed to delete task: ${err.message}`);
    }
  };

  // 2. Global Notification / Task Search for All Users
  const handleSearchNotifications = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    setSearchLoading(true);
    setSearchExecuted(true);
    setError(null);

    try {
      let docsList: any[] = [];

      const cleanUserId = searchUserId.trim();

      if (cleanUserId) {
        // Search specific user's tasks subcollection
        const userTasksRef = collection(activeDb, "users", cleanUserId, "tasks");
        const querySnapshot = await getDocs(userTasksRef);
        docsList = querySnapshot.docs.map((d) => ({
          docSnap: d,
          userId: cleanUserId,
        }));
      } else {
        // Search across all users via collectionGroup
        const tasksGroupRef = collectionGroup(activeDb, "tasks");
        const querySnapshot = await getDocs(tasksGroupRef);
        docsList = querySnapshot.docs.map((d) => {
          const pathSegments = d.ref.path.split("/");
          const uId = pathSegments.length >= 2 ? pathSegments[1] : "unknown";
          return {
            docSnap: d,
            userId: uId,
          };
        });
      }

      // Convert docs to SearchTaskItem objects
      let items: SearchTaskItem[] = docsList.map((item) => ({
        task: mapDocToTask(item.docSnap.id, item.docSnap.data()),
        userId: item.userId,
      }));

      // Apply Date Range Filter if provided
      if (startDate) {
        const startMs = new Date(`${startDate}T00:00:00`).getTime();
        items = items.filter((item) => {
          const taskMs = item.task.createdAt?.toMillis ? item.task.createdAt.toMillis() : 0;
          return taskMs >= startMs;
        });
      }

      if (endDate) {
        const endMs = new Date(`${endDate}T23:59:59.999`).getTime();
        items = items.filter((item) => {
          const taskMs = item.task.createdAt?.toMillis ? item.task.createdAt.toMillis() : 0;
          return taskMs <= endMs;
        });
      }

      // Sort by newest first
      items.sort((a, b) => {
        const timeA = a.task.createdAt?.toMillis ? a.task.createdAt.toMillis() : 0;
        const timeB = b.task.createdAt?.toMillis ? b.task.createdAt.toMillis() : 0;
        return timeB - timeA;
      });

      // Limit to 10 most recent matching messages
      const top10 = items.slice(0, 10);
      setSearchResults(top10);
    } catch (err: any) {
      console.error("Error searching notifications:", err);
      setError(`Search error: ${err.message}`);
    } finally {
      setSearchLoading(false);
    }
  };

  // Handle deleting any user task from global search
  const handleDeleteSearchResultTask = async (userId: string, taskId: string) => {
    if (!userId || !taskId) return;
    if (!window.confirm(`Are you sure you want to delete task "${taskId}" from user /users/${userId}/tasks?`)) return;

    try {
      await deleteDoc(doc(activeDb, "users", userId, "tasks", taskId));
      // Re-run search to refresh results
      await handleSearchNotifications();
      // Also refresh personal tasks if it was own task
      if (userId === targetUserId) {
        await loadMyTasks();
      }
    } catch (err: any) {
      console.error("Failed to delete search task:", err);
      setError(`Failed to delete task: ${err.message}`);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-10">
      
      {/* Welcome Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/60 to-slate-900 border border-slate-800 shadow-xl flex items-center justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            Admin Role Active
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-100">
            Welcome, {userFullName} 📝
          </h1>
        </div>
      </div>

      {/* Global Error Alert */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SECTION 1: Personal Messages / Tasks (Send & Delete Own Messages) */}
      <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center gap-2 mb-4 border-b border-slate-800/80 pb-3">
          <MessageSquare className="w-5 h-5 text-indigo-400" />
          <h2 className="text-lg font-bold text-slate-100">My Messages & Tasks</h2>
        </div>

        {/* Add Personal Task Form */}
        <form onSubmit={handleAddMyTask} className="mb-6">
          <div className="relative flex items-center">
            <input
              type="text"
              value={myTaskText}
              onChange={(e) => setMyTaskText(e.target.value)}
              placeholder="Type a new task and press Enter..."
              className="w-full pl-5 pr-32 py-3 bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm transition-all"
            />
            <button
              type="submit"
              disabled={submitting || !myTaskText.trim()}
              className="absolute right-2 inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all shadow-md shadow-indigo-600/30 disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              Add Task
            </button>
          </div>
        </form>

        {/* Personal Tasks List */}
        <div className="space-y-2.5">
          {myTasksLoading ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Loading my tasks...
            </div>
          ) : myTasks.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800/60">
              No personal tasks found.
            </div>
          ) : (
            myTasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 hover:border-slate-700 transition-all"
              >
                <div className="flex-1 pr-4">
                  <p className="text-sm font-medium text-slate-200">
                    {task.text}
                  </p>
                  <span className="flex items-center gap-1 mt-1 text-[11px] text-slate-500">
                    <Clock className="w-3 h-3 text-slate-600" />
                    {formatTaskTime(task.createdAt)}
                  </span>
                </div>

                <button
                  onClick={() => handleDeleteMyTask(task.id)}
                  title="Delete message"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold transition-all shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* SECTION 2: Search Notifications / Tasks for All Users */}
      <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center gap-2 mb-4 border-b border-slate-800/80 pb-3">
          <Filter className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="text-lg font-bold text-slate-100">Search All User Notifications & Messages</h2>
            <p className="text-xs text-slate-400">Filter notifications by User ID and Date Range (Lists top 10 most recent)</p>
          </div>
        </div>

        {/* Filter Form */}
        <form onSubmit={handleSearchNotifications} className="mb-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            
            {/* User ID Filter */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-indigo-400" />
                Target User ID
              </label>
              <input
                type="text"
                value={searchUserId}
                onChange={(e) => setSearchUserId(e.target.value)}
                placeholder="Leave blank for ALL users"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500 transition-all"
              />
            </div>

            {/* Start Date Filter */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                Start Date (From)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-amber-500 transition-all cursor-pointer"
              />
            </div>

            {/* End Date Filter */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-rose-400" />
                End Date (To)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-amber-500 transition-all cursor-pointer"
              />
            </div>

          </div>

          <div className="flex items-center justify-end gap-3">
            {(searchUserId || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearchUserId("");
                  setStartDate("");
                  setEndDate("");
                  setSearchResults([]);
                  setSearchExecuted(false);
                }}
                className="px-3.5 py-2 rounded-xl text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Clear Filters
              </button>
            )}

            <button
              type="submit"
              disabled={searchLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white font-semibold text-xs transition-all shadow-md shadow-amber-600/20 disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              Search Notifications
            </button>
          </div>
        </form>

        {/* Search Results Display (Top 10) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 mb-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Most Recent Search Results (Max 10)
            </h3>
            {searchExecuted && (
              <span className="text-xs text-amber-400 font-mono">
                Found {searchResults.length} matching item(s)
              </span>
            )}
          </div>

          {searchLoading ? (
            <div className="py-8 text-center">
              <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
              <p className="text-xs text-slate-500">Searching notifications across subcollections...</p>
            </div>
          ) : !searchExecuted ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800/60">
              Use the form above to search user notifications by User ID or Date Range.
            </div>
          ) : searchResults.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/40 rounded-xl border border-slate-800/60">
              No notifications found matching search filters.
            </div>
          ) : (
            searchResults.map((item) => (
              <div
                key={`${item.userId}-${item.task.id}`}
                className="flex items-center justify-between p-4 rounded-xl bg-slate-950/90 border border-slate-800 hover:border-amber-500/30 transition-all"
              >
                <div className="flex-1 pr-4">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                      <User className="w-3 h-3" />
                      userId: {item.userId}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      /users/{item.userId}/tasks/{item.task.id}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-200">
                    {item.task.text}
                  </p>
                  <span className="flex items-center gap-1 mt-1 text-[11px] text-slate-500">
                    <Clock className="w-3 h-3 text-slate-600" />
                    {formatTaskTime(item.task.createdAt)}
                  </span>
                </div>

                <button
                  onClick={() => handleDeleteSearchResultTask(item.userId, item.task.id)}
                  title="Delete user task (Admin Override)"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold transition-all shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      </section>

    </div>
  );
};
