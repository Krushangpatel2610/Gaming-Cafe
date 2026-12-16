import { formatCurrency, currencySymbol } from '../lib/currency';
import React, { useState } from "react";
import { motion } from "motion/react";
import {
  Monitor,
  Cpu,
  Play,
  Power,
  AlertTriangle,
  Clock,
  Search,
  Filter,
  Users,
  Terminal,
  Zap,
  Info,
  DollarSign,
  Lock,
  Unlock,
  LogOut,
  Plus,
  X,
  ChevronDown,
  Trash2,
  KeyRound,
  Copy,
  Pencil,
  Gamepad2,
  Check,
  Loader2,
  AppWindow,
  Eye,
  EyeOff,
  Mouse,
  Keyboard,
  Headphones,
  Usb,
  HardDrive
} from "lucide-react";
import { PC, PCStatus, PCGroup } from "../types";
import { ApiCustomer, ApiSystemType, ApiSystemPlatform, ApiPeripheralDevice, ApiPeripheralEvent } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { CreateSystemBody, UpdateSystemBody, getSystemPeripherals } from "../api/systems";
import { listStationGames, installGame, uninstallGame, StationGame } from "../api/games";
import { listStationApps, installApp, uninstallApp, StationApp } from "../api/apps";

interface LivePCsViewProps {
  currency: string;
  pcs: PC[];
  customers: ApiCustomer[];
  systemTypes: ApiSystemType[];
  getHourlyRateForPC: (pc: PC) => number;
  onUpdatePCStatus: (pcId: string, status: PCStatus, currentUser?: string, durationMinutes?: number, customerId?: string) => void;
  onStopSession: (pcId: string) => void;
  onExtendSession: (pcId: string, additionalMinutes: number) => void;
  onLockPC: (pcId: string) => void;
  onUnlockPC: (pcId: string) => void;
  onForceLogoutPC?: (pcId: string) => void;
  onPowerTogglePC?: (pcId: string) => void;
  onAddSystem: (body: CreateSystemBody) => Promise<{ systemId: string; apiKey: string } | null>;
  onEditSystem: (pcId: string, body: UpdateSystemBody) => Promise<boolean>;
  onCreateSystemType: (name: string, hourlyBaseRate: number) => Promise<string | null>;
  onDeleteSystem: (pcId: string) => void;
  onRegenerateKey: (pcId: string) => Promise<string | null>;
  onEndBreak?: (pcId: string) => void;
}

const PLATFORMS: ApiSystemPlatform[] = ["pc", "ps5", "ps4", "xbox", "vr", "other"];

export default function LivePCsView({ currency, pcs,
  customers,
  systemTypes,
  getHourlyRateForPC,
  onUpdatePCStatus,
  onStopSession,
  onExtendSession,
  onEndBreak,
  onLockPC,
  onUnlockPC,
  onForceLogoutPC,
  onPowerTogglePC,
  onAddSystem,
  onEditSystem,
  onCreateSystemType,
  onDeleteSystem,
  onRegenerateKey
}: LivePCsViewProps) {
  const { admin, storeId } = useAuth();
  const canManageHardware = admin?.role === "super_admin" || admin?.role === "admin";
  const [selectedGroup, setSelectedGroup] = useState<string>("All");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activePCDetailId, setActivePCDetailId] = useState<string | null>(null);

  // Add Terminal modal state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>("");
  const [newStationNumber, setNewStationNumber] = useState<number>(1);
  const [newPlatform, setNewPlatform] = useState<ApiSystemPlatform>("pc");
  const [newSystemTypeId, setNewSystemTypeId] = useState<string>("");
  const [newCustomRate, setNewCustomRate] = useState<string>("");
  const [newIp, setNewIp] = useState<string>("");
  const [newMac, setNewMac] = useState<string>("");
  const [newCpu, setNewCpu] = useState<string>("");
  const [newGpu, setNewGpu] = useState<string>("");
  const [newRam, setNewRam] = useState<string>("");
  const [newMonitor, setNewMonitor] = useState<string>("");
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);
  const [revealedSystemId, setRevealedSystemId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Edit Terminal modal state — rename + reassign pricing tier (systemTypeId).
  // "__custom__" is a sentinel select value (never a real systemTypeId) that
  // reveals a rate input; submitting creates a one-off system type for it.
  const [editPCId, setEditPCId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>("");
  const [editStationNumber, setEditStationNumber] = useState<string>("");
  const [editPlatform, setEditPlatform] = useState<ApiSystemPlatform>("pc");
  const [editSystemTypeId, setEditSystemTypeId] = useState<string>("");
  const [editCustomRate, setEditCustomRate] = useState<string>("");
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);
  const [editPCNewApiKey, setEditPCNewApiKey] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState<boolean>(true);
  const [copiedApiKey, setCopiedApiKey] = useState<boolean>(false);
  const CUSTOM_RATE_VALUE = "__custom__";

  // Modal State for starting a session
  const [startSessionPCId, setStartSessionPCId] = useState<string | null>(null);

  // Peripherals & USB Events Modal State
  const [peripheralModalPC, setPeripheralModalPC] = useState<PC | null>(null);
  const [peripheralModalLoading, setPeripheralModalLoading] = useState<boolean>(false);
  const [peripheralConnected, setPeripheralConnected] = useState<ApiPeripheralDevice[]>([]);
  const [peripheralEvents, setPeripheralEvents] = useState<ApiPeripheralEvent[]>([]);

  const openPeripheralsModal = async (pc: PC) => {
    setPeripheralModalPC(pc);
    setPeripheralConnected(pc.peripherals ?? []);
    setPeripheralEvents([]);
    if (!storeId) return;
    setPeripheralModalLoading(true);
    try {
      const res = await getSystemPeripherals(storeId, pc.id);
      setPeripheralConnected(res.connected);
      setPeripheralEvents(res.recentEvents);
    } catch {
      // Keep live card state if fetch fails
    } finally {
      setPeripheralModalLoading(false);
    }
  };
  const [isGuest, setIsGuest] = useState<boolean>(true);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [customGuestName, setCustomGuestName] = useState<string>("Gamer Guest");
  const [duration, setDuration] = useState<number>(60); // minutes, member path only — guests get a fixed 2hr walk-in block

  // Modal State for Force Logout & Real Power Off/On
  const [forceLogoutTarget, setForceLogoutTarget] = useState<PC | null>(null);
  const [powerTarget, setPowerTarget] = useState<{ pc: PC } | null>(null);

  // Modal State for extending a session
  const [extendSessionPCId, setExtendSessionPCId] = useState<string | null>(null);
  const [additionalMinutes, setAdditionalMinutes] = useState<number>(30);

  // Station Games & Apps modal state (station-specific paths & installation)
  const [stationModalTab, setStationModalTab] = useState<"games" | "apps">("games");
  const [stationGamesPC, setStationGamesPC] = useState<PC | null>(null);
  const [stationGames, setStationGames] = useState<StationGame[]>([]);
  const [loadingStationGames, setLoadingStationGames] = useState<boolean>(false);
  const [stationGamesSearch, setStationGamesSearch] = useState<string>("");
  const [savingStationGameId, setSavingStationGameId] = useState<string | null>(null);
  const [stationGamePaths, setStationGamePaths] = useState<Record<string, string>>({});

  const [stationApps, setStationApps] = useState<StationApp[]>([]);
  const [loadingStationApps, setLoadingStationApps] = useState<boolean>(false);
  const [savingStationAppId, setSavingStationAppId] = useState<string | null>(null);
  const [stationAppPaths, setStationAppPaths] = useState<Record<string, string>>({});

  const openStationGamesModal = async (pc: PC) => {
    setStationGamesPC(pc);
    setStationModalTab("games");
    setLoadingStationGames(true);
    setLoadingStationApps(true);
    setStationGamesSearch("");
    if (storeId) {
      try {
        const [games, apps] = await Promise.all([
          listStationGames(storeId, pc.id).catch(e => { console.error(e); return [] as StationGame[]; }),
          listStationApps(storeId, pc.id).catch(e => { console.error(e); return [] as StationApp[]; })
        ]);
        setStationGames(games);
        const gPaths: Record<string, string> = {};
        games.forEach(g => {
          gPaths[g.id] = g.executablePath || "";
        });
        setStationGamePaths(gPaths);

        setStationApps(apps);
        const aPaths: Record<string, string> = {};
        apps.forEach(a => {
          aPaths[a.id] = a.executablePath || "";
        });
        setStationAppPaths(aPaths);
      } catch (err) {
        console.error("Failed to load station games/apps:", err);
      } finally {
        setLoadingStationGames(false);
        setLoadingStationApps(false);
      }
    } else {
      setLoadingStationGames(false);
      setLoadingStationApps(false);
    }
  };

  const handleToggleStationGame = async (game: StationGame) => {
    if (!storeId || !stationGamesPC) return;
    setSavingStationGameId(game.id);
    try {
      if (game.isInstalled) {
        await uninstallGame(storeId, stationGamesPC.id, game.id);
        setStationGames(prev => prev.map(g => g.id === game.id ? { ...g, isInstalled: false } : g));
      } else {
        const path = stationGamePaths[game.id]?.trim() || null;
        await installGame(storeId, stationGamesPC.id, game.id, path);
        setStationGames(prev => prev.map(g => g.id === game.id ? { ...g, isInstalled: true, executablePath: path } : g));
      }
    } catch (err) {
      console.error("Failed to update station game installation:", err);
    } finally {
      setSavingStationGameId(null);
    }
  };

  const handleSaveStationGamePath = async (gameId: string) => {
    if (!storeId || !stationGamesPC) return;
    setSavingStationGameId(gameId);
    try {
      const path = stationGamePaths[gameId]?.trim() || null;
      await installGame(storeId, stationGamesPC.id, gameId, path);
      setStationGames(prev => prev.map(g => g.id === gameId ? { ...g, isInstalled: true, executablePath: path } : g));
    } catch (err) {
      console.error("Failed to save station executable path:", err);
    } finally {
      setSavingStationGameId(null);
    }
  };

  const handleToggleStationApp = async (app: StationApp) => {
    if (!storeId || !stationGamesPC) return;
    setSavingStationAppId(app.id);
    try {
      if (app.isInstalled) {
        await uninstallApp(storeId, stationGamesPC.id, app.id);
        setStationApps(prev => prev.map(a => a.id === app.id ? { ...a, isInstalled: false } : a));
      } else {
        const path = stationAppPaths[app.id]?.trim() || null;
        await installApp(storeId, stationGamesPC.id, app.id, path);
        setStationApps(prev => prev.map(a => a.id === app.id ? { ...a, isInstalled: true, executablePath: path } : a));
      }
    } catch (err) {
      console.error("Failed to update station app installation:", err);
    } finally {
      setSavingStationAppId(null);
    }
  };

  const handleSaveStationAppPath = async (appId: string) => {
    if (!storeId || !stationGamesPC) return;
    setSavingStationAppId(appId);
    try {
      const path = stationAppPaths[appId]?.trim() || null;
      await installApp(storeId, stationGamesPC.id, appId, path);
      setStationApps(prev => prev.map(a => a.id === appId ? { ...a, isInstalled: true, executablePath: path } : a));
    } catch (err) {
      console.error("Failed to save station app executable path:", err);
    } finally {
      setSavingStationAppId(null);
    }
  };

  // Filter computations
  const filteredPCs = pcs.filter(pc => {
    const matchesGroup = selectedGroup === "All" || pc.group === selectedGroup;
    const matchesStatus = selectedStatus === "All" || pc.status === selectedStatus;
    const matchesSearch = pc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          pc.ip.includes(searchQuery) ||
                          (pc.currentUser && pc.currentUser.toLowerCase().includes(searchQuery.toLowerCase())) ||
                          pc.specs.cpu.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          pc.specs.gpu.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesGroup && matchesStatus && matchesSearch;
  });

  const getStatusBadge = (status: PCStatus) => {
    switch (status) {
      case PCStatus.AVAILABLE:
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case PCStatus.IN_USE:
        return "bg-indigo-50 text-indigo-700 border-indigo-200";
      case PCStatus.MAINTENANCE:
        return "bg-amber-50 text-amber-700 border-amber-200 animate-pulse";
      case PCStatus.OFFLINE:
        return "bg-slate-100 text-slate-500 border-slate-200";
      default:
        return "bg-slate-50 text-slate-500 border-slate-100";
    }
  };

  const handleStartSessionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startSessionPCId) return;

    if (isGuest) {
      onUpdatePCStatus(startSessionPCId, PCStatus.IN_USE, customGuestName || "Guest Gamer", undefined, undefined);
    } else {
      const selectedCustomer = customers.find(c => c.userId === selectedCustomerId);
      if (!selectedCustomer) return;
      onUpdatePCStatus(startSessionPCId, PCStatus.IN_USE, selectedCustomer.name || "Member", duration, selectedCustomer.userId);
    }
    setStartSessionPCId(null);
    setSelectedCustomerId("");
    setCustomGuestName("Gamer Guest");
  };

  const handleExtendSessionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendSessionPCId) return;

    onExtendSession(extendSessionPCId, additionalMinutes);
    setExtendSessionPCId(null);
  };

  const startPC = pcs.find(p => p.id === startSessionPCId);
  const startRate = startPC ? getHourlyRateForPC(startPC) : 0;
  const extendPC = pcs.find(p => p.id === extendSessionPCId);
  const extendRate = extendPC ? getHourlyRateForPC(extendPC) : 0;

  const resetAddForm = () => {
    setNewName("");
    setNewStationNumber(pcs.length + 1);
    setNewPlatform("pc");
    setNewSystemTypeId("");
    setNewCustomRate("");
    setNewIp("");
    setNewMac("");
    setNewCpu("");
    setNewGpu("");
    setNewRam("");
    setNewMonitor("");
    setShowAdvanced(false);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const specs: Record<string, string> = {};
    if (newCpu) specs.cpu = newCpu;
    if (newGpu) specs.gpu = newGpu;
    if (newRam) specs.ram = newRam;
    if (newMonitor) specs.monitor = newMonitor;

    let systemTypeId = newSystemTypeId || undefined;
    if (newSystemTypeId === CUSTOM_RATE_VALUE) {
      const rate = parseFloat(newCustomRate);
      if (!rate || rate <= 0) return;
      const newTypeId = await onCreateSystemType(`${newName} — Custom Rate`, rate);
      if (!newTypeId) return;
      systemTypeId = newTypeId;
    }

    const result = await onAddSystem({
      name: newName,
      stationNumber: newStationNumber,
      platform: newPlatform,
      systemTypeId,
      ipAddress: newIp || undefined,
      macAddress: newMac || undefined,
      specs: Object.keys(specs).length > 0 ? specs : undefined
    });
    setShowAddModal(false);
    resetAddForm();
    if (result) {
      setRevealedApiKey(result.apiKey);
      setRevealedSystemId(result.systemId);
    }
  };

  const handleRegenerateClick = async (pcId: string, pcName: string) => {
    if (!window.confirm(`Regenerate the API key for ${pcName}? The old key will stop working immediately — update the agent config right after.`)) return;
    const apiKey = await onRegenerateKey(pcId);
    if (apiKey) {
      if (editPCId === pcId) {
        setEditPCNewApiKey(apiKey);
        setShowApiKey(true);
      } else {
        setRevealedApiKey(apiKey);
        setRevealedSystemId(pcId);
      }
    }
  };

  const handleDeleteClick = (pcId: string, pcName: string) => {
    if (!window.confirm(`Deactivate ${pcName}? It will no longer appear as a bookable terminal.`)) return;
    onDeleteSystem(pcId);
  };

  const handleEditClick = (pc: PC) => {
    setEditPCId(pc.id);
    setEditName(pc.name);
    setEditStationNumber(pc.stationNumber != null ? String(pc.stationNumber) : "");
    setEditPlatform((pc.platform as ApiSystemPlatform) || "pc");
    setEditSystemTypeId(pc.systemTypeId || "");
    setEditCustomRate("");
    setEditPCNewApiKey(null);
    setShowApiKey(true);
    setCopiedApiKey(false);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPCId) return;
    setEditSubmitting(true);

    let systemTypeId = editSystemTypeId || undefined;
    if (editSystemTypeId === CUSTOM_RATE_VALUE) {
      const rate = parseFloat(editCustomRate);
      if (!rate || rate <= 0) {
        setEditSubmitting(false);
        return;
      }
      const newTypeId = await onCreateSystemType(`${editName} — Custom Rate`, rate);
      if (!newTypeId) {
        setEditSubmitting(false);
        return;
      }
      systemTypeId = newTypeId;
    }

    const stationNumber = editStationNumber.trim() ? parseInt(editStationNumber, 10) : undefined;
    const ok = await onEditSystem(editPCId, {
      name: editName,
      systemTypeId,
      platform: editPlatform,
      ...(stationNumber ? { stationNumber } : {}),
    });
    setEditSubmitting(false);
    if (ok) setEditPCId(null);
  };

  const editPC = pcs.find(p => p.id === editPCId);
  const activeEditApiKey = editPCNewApiKey || editPC?.apiKey || null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-precision">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display">Live Terminals & Hardware Grid</h2>
          <p className="text-xs text-slate-400 mt-1">
            Real-time status tracking, hardware profiling, power toggles, and direct terminal management.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs overflow-x-auto max-w-full">
            {["All", PCGroup.VIP, PCGroup.STANDARD, PCGroup.CONSOLE, PCGroup.STREAMING].map((group) => (
              <button
                key={group}
                onClick={() => setSelectedGroup(group)}
                className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                  selectedGroup === group
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-950"
                }`}
              >
                {group === "All" ? "All Zones" : group.split(" ")[0]}
              </button>
            ))}
          </div>
          {canManageHardware && (
            <button
              onClick={() => { resetAddForm(); setShowAddModal(true); }}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-500/10 flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Terminal</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search controls */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Search */}
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search terminal ID, GPU, active customer name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm"
          />
        </div>

        {/* Status Dropdown */}
        <div className="relative">
          <Filter className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm appearance-none cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value={PCStatus.AVAILABLE}>Available</option>
            <option value={PCStatus.IN_USE}>In-Use</option>
            <option value={PCStatus.MAINTENANCE}>Maintenance</option>
            <option value={PCStatus.OFFLINE}>Offline</option>
          </select>
        </div>

        {/* Info card of filters */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between text-xs text-slate-500 font-mono">
          <span>Filtered Terminals:</span>
          <span className="font-bold text-slate-900">{filteredPCs.length} of {pcs.length}</span>
        </div>
      </div>

      {/* Grid Layout of PCs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredPCs.map((pc) => {
          const isDetailActive = activePCDetailId === pc.id;
          const rate = getHourlyRateForPC(pc);

          const formatRemaining = (seconds?: number) => {
            if (seconds === undefined) return "Unlimited";
            const h = Math.floor(seconds / 3600);
            const m = Math.floor((seconds % 3600) / 60);
            return `${h}h ${m}m left`;
          };

          const isUUID = (val?: string | null) =>
            Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));

          let displayName = pc.currentUser;
          let displayPhone = pc.currentUserPhone;

          if (!displayName || isUUID(displayName)) {
            const cust = customers.find(c => (displayName && (c.userId === displayName || c.id === displayName)));
            if (cust?.name && !isUUID(cust.name)) {
              displayName = cust.name;
            } else if (cust?.phone) {
              displayName = cust.phone;
            } else if (displayName && isUUID(displayName)) {
              displayName = `Member ${displayName.slice(0, 6)}`;
            } else {
              displayName = "Guest User";
            }
            if (!displayPhone && cust?.phone) {
              displayPhone = cust.phone;
            }
          }

          return (
            <div
              key={pc.id}
              className={`bg-white rounded-xl border transition-all duration-150 flex flex-col shadow-precision overflow-hidden ${
                pc.status === PCStatus.IN_USE
                  ? "border-indigo-200 ring-2 ring-indigo-500/5"
                  : pc.status === PCStatus.MAINTENANCE
                  ? "border-amber-200"
                  : "border-slate-200"
              }`}
            >
              {/* PC Header */}
              <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(pc.id);
                        setCopiedId(pc.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="text-[11px] font-mono font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-1 bg-slate-200/70 hover:bg-indigo-50 px-1.5 py-0.5 rounded transition-colors"
                      title={`Click to copy full System ID: ${pc.id}`}
                    >
                      <span>{copiedId === pc.id ? "COPIED ID!" : pc.id.slice(0, 8).toUpperCase()}</span>
                      {copiedId === pc.id ? (
                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 opacity-60" />
                      )}
                    </button>
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                    <span className="text-xs font-semibold text-slate-500 font-mono truncate">{pc.group}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-800 mt-1 truncate">{pc.name}</h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canManageHardware && (
                    <div className="flex items-center gap-0.5 bg-white border border-slate-200/80 rounded-lg p-0.5 shadow-sm">
                      <button
                        onClick={() => handleEditClick(pc)}
                        className="p-1 hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 rounded transition-colors"
                        title="Edit terminal settings & pricing"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRegenerateClick(pc.id, pc.name)}
                        className="p-1 hover:bg-amber-50 text-slate-400 hover:text-amber-600 rounded transition-colors"
                        title="Regenerate this terminal's API key"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(pc.id, pc.name)}
                        className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded transition-colors"
                        title="Deactivate this terminal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${getStatusBadge(pc.status)}`}>
                    {pc.status}
                  </span>
                </div>
              </div>

              {/* PC Content details */}
              <div className="p-5 flex-1 space-y-4">
                {/* Active user state if In Use */}
                {pc.status === PCStatus.IN_USE ? (
                  <div className="bg-indigo-50/60 rounded-lg p-3 border border-indigo-100/50 space-y-2">
                    <div className="flex justify-between items-center">
                      <div className="flex items-center space-x-1.5" title={displayPhone ? `Phone: ${displayPhone}` : displayName}>
                        <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="text-xs font-bold text-indigo-900 truncate" title={displayPhone ? `${displayName} (${displayPhone})` : displayName}>
                          {displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {pc.inBreak && (
                          <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded border border-amber-300">
                            On Break
                          </span>
                        )}
                        <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-1.5 py-0.5 rounded">Active</span>
                      </div>
                    </div>
                    <div className="flex justify-between items-center text-[11px] text-indigo-800 font-mono">
                      <div className="flex items-center space-x-1">
                        <Clock className={`w-3 h-3 ${pc.timeRemaining !== undefined && pc.timeRemaining <= 900 ? "text-amber-600 animate-pulse" : "text-indigo-600"}`} />
                        <span className={pc.timeRemaining !== undefined && pc.timeRemaining <= 900 ? "text-amber-700 font-bold" : ""}>
                          {formatRemaining(pc.timeRemaining)}
                        </span>
                      </div>
                      <span className="font-bold">{formatCurrency(rate.toFixed(2), currency)}/hr</span>
                    </div>
                    <div className="border-t border-indigo-100/60 pt-1.5 text-[10px] font-mono">
                      {pc.targetCapMinutes != null || pc.initialCapMinutes != null ? (
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-400 shrink-0">Duration:</span>
                          <span className="bg-indigo-100/80 text-indigo-800 px-1.5 py-0.5 rounded font-semibold text-right truncate">
                            {(() => {
                              const init = pc.initialCapMinutes ?? pc.targetCapMinutes ?? 60;
                              const initH = Math.floor(init / 60);
                              const initM = init % 60;
                              const initStr = `${initH}h ${initM.toString().padStart(2, '0')}m`;
                              const remStr = formatRemaining(pc.timeRemaining);
                              const ext = pc.extensionMinutes ?? 0;
                              const extH = Math.floor(ext / 60);
                              const extM = ext % 60;
                              const extStr = ext > 0 ? `, ${extH}h ${extM.toString().padStart(2, '0')}m ext` : "";
                              return `Selected: ${initStr} - ${remStr}${extStr}`;
                            })()}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-400 shrink-0">Duration:</span>
                          <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold truncate">
                            No limit selected · {formatRemaining(pc.timeRemaining)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-400 font-mono uppercase">Idle Station</p>
                    <p className="text-xs font-semibold text-slate-600">
                      {pc.status === PCStatus.AVAILABLE
                        ? `Ready for login • ₹${rate.toFixed(2)}/hr`
                        : pc.status === PCStatus.MAINTENANCE
                        ? "Currently in diagnostics"
                        : "Powered off / Offline"}
                    </p>
                  </div>
                )}

                {/* PC specs compact list - only show when defined, never show "Unknown" */}
                {((pc.specs.gpu && pc.specs.gpu !== "Unknown") || (pc.ip && pc.ip !== "—")) && (
                  <div className="space-y-1.5 text-xs text-slate-500">
                    {pc.specs.gpu && pc.specs.gpu !== "Unknown" && (
                      <div className="flex items-center space-x-1.5">
                        <Cpu className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{pc.specs.gpu}</span>
                      </div>
                    )}
                    {pc.ip && pc.ip !== "—" && (
                      <div className="flex items-center space-x-1.5">
                        <Terminal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono text-[10px] text-slate-400">{pc.ip}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Live USB / Peripheral status pills */}
                {(() => {
                  const list = pc.peripherals ?? [];
                  const hasMouse = list.some((d) => d.category === "mouse");
                  const hasKb = list.some((d) => d.category === "keyboard");
                  const hasHeadset = list.some((d) => d.category === "headset");
                  const usbStorageCount = list.filter((d) => d.category === "usb_storage").length;
                  const hasAnyReported = list.length > 0 || pc.status !== PCStatus.OFFLINE;

                  if (!hasAnyReported) return null;

                  return (
                    <button
                      type="button"
                      onClick={() => openPeripheralsModal(pc)}
                      className="w-full flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-[10px] font-medium text-left hover:opacity-85 transition-opacity"
                      title="Click to inspect connected USB devices and plug/unplug history"
                    >
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                          hasMouse
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-600 border-red-200"
                        }`}
                      >
                        <Mouse className="w-3 h-3" />
                        <span>Mouse</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                          hasKb
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-600 border-red-200"
                        }`}
                      >
                        <Keyboard className="w-3 h-3" />
                        <span>KB</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                          hasHeadset
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-600 border-red-200"
                        }`}
                      >
                        <Headphones className="w-3 h-3" />
                        <span>Audio</span>
                      </span>
                      {usbStorageCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300 font-bold">
                          <HardDrive className="w-3 h-3" />
                          <span>USB Drive ({usbStorageCount})</span>
                        </span>
                      )}
                    </button>
                  );
                })()}

                {/* Extended Specs fold-out */}
                {isDetailActive && (
                  <div className="pt-3 border-t border-slate-100 space-y-2 text-xs bg-slate-50 p-2.5 rounded-lg border">
                    <p className="font-bold text-[10px] text-slate-400 uppercase font-mono tracking-wider">Specifications:</p>
                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                      <div>
                        <span className="text-slate-400 block">CPU:</span>
                        <span className="text-slate-700 font-medium truncate block">{pc.specs.cpu}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">RAM:</span>
                        <span className="text-slate-700 font-medium block">{pc.specs.ram}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400 block">Monitor:</span>
                        <span className="text-slate-700 font-medium block truncate">{pc.specs.monitor}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* PC Actions Footer */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => setActivePCDetailId(isDetailActive ? null : pc.id)}
                    className="p-1.5 hover:bg-slate-200/60 rounded text-slate-500 hover:text-slate-700 font-mono text-[11px]"
                    title="Toggle hardware specs details"
                  >
                    <Info className="w-4 h-4 inline mr-1" />
                    Specs
                  </button>

                  <div className="flex items-center space-x-1.5">
                    {pc.status === PCStatus.IN_USE ? (
                      <>
                        {pc.inBreak && onEndBreak && (
                          <button
                            onClick={() => onEndBreak(pc.id)}
                            className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-[11px] font-bold border border-amber-300 shadow-sm"
                            title="End player break and resume session"
                          >
                            End Break
                          </button>
                        )}
                        <button
                          onClick={() => setExtendSessionPCId(pc.id)}
                          className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200/50"
                          title="Extend current play session"
                        >
                          +Time
                        </button>
                        <button
                          onClick={() => onStopSession(pc.id)}
                          className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg text-[11px] font-bold border border-red-200/50"
                          title="Force release/stop session"
                        >
                          Release
                        </button>
                      </>
                    ) : pc.status === PCStatus.OFFLINE ? (
                      <span className="text-[11px] text-slate-400 font-mono italic px-2 py-1 bg-slate-100 rounded-lg">Powered Off</span>
                    ) : (
                      <>
                        {/* Available controls */}
                        <button
                          onClick={() => {
                            if (pc.status === PCStatus.AVAILABLE) {
                              setStartSessionPCId(pc.id);
                            } else {
                              onUpdatePCStatus(pc.id, PCStatus.AVAILABLE);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border ${
                            pc.status === PCStatus.AVAILABLE
                              ? "bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-600 shadow-sm"
                              : "bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200"
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{pc.status === PCStatus.AVAILABLE ? "Start" : "Ready"}</span>
                        </button>

                        {/* Maintenance / Offline toggles */}
                        <button
                          onClick={() => {
                            const nextStatus = pc.status === PCStatus.MAINTENANCE ? PCStatus.AVAILABLE : PCStatus.MAINTENANCE;
                            onUpdatePCStatus(pc.id, nextStatus);
                          }}
                          className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-amber-600 rounded-lg"
                          title="Toggle maintenance state"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => {
                            if (onPowerTogglePC) {
                              setPowerTarget({ pc });
                            } else {
                              onUpdatePCStatus(pc.id, PCStatus.OFFLINE);
                            }
                          }}
                          className="p-1.5 border rounded-lg bg-white hover:bg-slate-100 text-slate-500 hover:text-red-600 border-slate-200"
                          title="Turn station OFF (Physically shut down PC)"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Remote controls: Force Logout (software only) & unlock */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/70">
                  <span className="text-[10px] text-slate-400 font-mono uppercase mr-auto">Remote:</span>
                  <button
                    onClick={() => {
                      if (onForceLogoutPC) {
                        setForceLogoutTarget(pc);
                      } else {
                        onLockPC(pc.id);
                      }
                    }}
                    className="px-2 py-1 bg-white hover:bg-amber-50 border border-slate-200 text-slate-600 hover:text-amber-700 rounded text-[10px] font-bold flex items-center space-x-1"
                    title="Logs the player out of GameCentral software. Does not lock or sign out Windows."
                  >
                    <LogOut className="w-3 h-3 text-amber-600" />
                    <span>Force logout</span>
                  </button>
                  <button
                    onClick={() => onUnlockPC(pc.id)}
                    className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-800 rounded text-[10px] font-bold flex items-center space-x-1"
                    title="Force-unlock this PC regardless of session state"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Unlock</span>
                  </button>
                  <button
                    onClick={() => openStationGamesModal(pc)}
                    className="px-2 py-1 bg-white hover:bg-indigo-50 border border-slate-200 text-slate-600 hover:text-indigo-700 rounded text-[10px] font-bold flex items-center space-x-1"
                    title="Manage installed games, apps & executable paths for this station"
                  >
                    <Gamepad2 className="w-3 h-3 text-indigo-600" />
                    <span>Games &amp; Apps</span>
                  </button>
                  {canManageHardware && (
                    <>
                      <button
                        onClick={() => handleEditClick(pc)}
                        className="px-2 py-1 bg-white hover:bg-indigo-50 border border-slate-200 text-slate-500 hover:text-indigo-700 rounded text-[10px] font-bold flex items-center space-x-1"
                        title="Edit terminal name / pricing tier"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleRegenerateClick(pc.id, pc.name)}
                        className="px-2 py-1 bg-white hover:bg-amber-50 border border-slate-200 text-slate-500 hover:text-amber-700 rounded text-[10px] font-bold flex items-center space-x-1"
                        title="Regenerate this terminal's API key"
                      >
                        <KeyRound className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(pc.id, pc.name)}
                        className="px-2 py-1 bg-white hover:bg-red-50 border border-slate-200 text-slate-500 hover:text-red-700 rounded text-[10px] font-bold flex items-center space-x-1"
                        title="Deactivate this terminal"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL: Start Session */}
      {startSessionPCId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden"
          >
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-bold text-slate-900 font-display">Start Gaming Session</h3>
              <p className="text-xs text-slate-400 mt-1">Configure user login credentials and rates for {startPC?.name}</p>
            </div>

            <form onSubmit={handleStartSessionSubmit} className="p-6 space-y-4">
              {/* User Type Choice */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">User Classification</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setIsGuest(true)}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all ${
                      isGuest
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700 shadow-sm"
                        : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    Guest Gamer
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGuest(false)}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all ${
                      !isGuest
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700 shadow-sm"
                        : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    Registered Member
                  </button>
                </div>
              </div>

              {/* Guest input or Member selector */}
              {isGuest ? (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Temporary Guest Name</label>
                  <input
                    type="text"
                    value={customGuestName}
                    onChange={(e) => setCustomGuestName(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all bg-slate-50"
                  />
                  <p className="text-[10px] text-slate-400 pt-1">Walk-in sessions are a standard 2-hour block (no reservation on file) — this goes through the real booking system, not just a bare session.</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Select Member Profile</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all bg-slate-50 appearance-none cursor-pointer"
                  >
                    <option value="">-- Select Member --</option>
                    {customers.filter(c => !c.isSuspended).map(cust => (
                      <option key={cust.userId} value={cust.userId}>
                        {cust.name || cust.phone || cust.userId.slice(0, 8)} (Balance: {formatCurrency(parseFloat(cust.creditsBalance).toFixed(2), currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Duration configuration — member path only, walk-ins are a fixed 2hr block */}
              {!isGuest && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Duration Option</label>
                  <div className="grid grid-cols-4 gap-2">
                    {[30, 60, 120, 240].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setDuration(mins)}
                        className={`py-1.5 px-2 text-[11px] font-bold rounded-lg border text-center transition-all ${
                          duration === mins
                            ? "bg-slate-900 border-slate-950 text-white shadow-sm"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {mins >= 60 ? `${mins / 60} hr` : `${mins} min`}
                      </button>
                    ))}
                  </div>
                  <div className="pt-2">
                    <input
                      type="number"
                      min="15"
                      max="1440"
                      value={duration}
                      onChange={(e) => setDuration(parseInt(e.target.value) || 60)}
                      className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg focus:outline-none bg-slate-50"
                      placeholder="Custom minutes (e.g. 180)"
                    />
                  </div>
                </div>
              )}

              {/* Cost Calculation block */}
              <div className="bg-indigo-50 p-3.5 rounded-lg border border-indigo-100 text-xs flex justify-between items-center">
                <div className="space-y-0.5">
                  <span className="text-indigo-800 font-semibold block">Estimated session cost:</span>
                  <span className="text-[10px] text-indigo-600 font-mono">
                    {isGuest ? 120 : duration} mins @ {formatCurrency(startRate.toFixed(2), currency)}/hr
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-lg font-bold text-indigo-900 font-mono">
                    {formatCurrency((((isGuest ? 120 : duration) / 60) * startRate).toFixed(2), currency)}
                  </span>
                </div>
              </div>

              {/* Form buttons */}
              <div className="flex space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStartSessionPCId(null)}
                  className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-all shadow-lg shadow-indigo-500/10"
                >
                  Initialize Login
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Extend Session */}
      {extendSessionPCId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-sm w-full border border-slate-200 overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-base font-bold text-slate-900 font-display">Extend Gaming Session</h3>
              <p className="text-xs text-slate-400 mt-1">Add additional gameplay credits to {extendPC?.name}</p>
            </div>

            <form onSubmit={handleExtendSessionSubmit} className="p-5 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Additional Time Option</label>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 30, 60, 120].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setAdditionalMinutes(mins)}
                      className={`py-1.5 px-2 text-[11px] font-bold rounded-lg border text-center transition-all ${
                        additionalMinutes === mins
                          ? "bg-indigo-600 border-indigo-700 text-white shadow-sm"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      +{mins}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Estimate cost increment */}
              <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-100 text-xs flex justify-between items-center">
                <div className="space-y-0.5">
                  <span className="text-indigo-800 font-semibold block">Incremental charge:</span>
                  <span className="text-[10px] text-indigo-600 font-mono">
                    +{additionalMinutes} mins @ {formatCurrency(extendRate.toFixed(2), currency)}/hr
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-base font-bold text-indigo-900 font-mono">
                    {formatCurrency(((additionalMinutes / 60) * extendRate).toFixed(2), currency)}
                  </span>
                </div>
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setExtendSessionPCId(null)}
                  className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-all shadow-lg"
                >
                  Add Time
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Edit Terminal — rename + reassign pricing tier. Pricing is
          per-system-type, not per-PC, so "changing the price" here means
          picking a different tier rather than typing a custom rate. */}
      {editPCId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden"
          >
            <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">Edit Terminal</h3>
                <p className="text-xs text-slate-400 mt-1">Update {editPC?.name}'s name, station number, platform and pricing tier.</p>
              </div>
              <button onClick={() => setEditPCId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {/* System ID & Agent API Key */}
              {editPC && (
                <div className="space-y-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  {/* System ID */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">System ID</label>
                      <button
                        type="button"
                        onClick={() => handleRegenerateClick(editPC.id, editPC.name)}
                        className="text-[10px] font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1 font-mono hover:underline"
                        title="Generate a new API key for this terminal"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>Regenerate API Key</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 bg-white border border-slate-200 text-slate-800 font-mono text-xs rounded-lg p-2 break-all">
                      <span className="flex-1 select-all">{editPC.id}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(editPC.id);
                          setCopiedId(editPC.id);
                          setTimeout(() => setCopiedId(null), 2000);
                        }}
                        className="text-slate-400 hover:text-indigo-600 shrink-0 p-1 rounded hover:bg-slate-100 transition-colors"
                        title="Copy System ID"
                      >
                        {copiedId === editPC.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Agent API Key */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Agent API Key</label>
                      {activeEditApiKey && (
                        <button
                          type="button"
                          onClick={() => setShowApiKey(!showApiKey)}
                          className="text-[10px] font-bold text-slate-400 hover:text-slate-600 flex items-center gap-1 font-mono hover:underline"
                          title={showApiKey ? "Hide API Key" : "Show API Key"}
                        >
                          {showApiKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          <span>{showApiKey ? "Hide" : "Show"}</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 bg-white border border-slate-200 text-slate-800 font-mono text-xs rounded-lg p-2 break-all">
                      {activeEditApiKey ? (
                        <>
                          <span className="flex-1 select-all">
                            {showApiKey ? activeEditApiKey : "••••••••••••••••••••••••••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(activeEditApiKey);
                              setCopiedApiKey(true);
                              setTimeout(() => setCopiedApiKey(false), 2000);
                            }}
                            className="text-slate-400 hover:text-indigo-600 shrink-0 p-1 rounded hover:bg-slate-100 transition-colors"
                            title="Copy Agent API Key"
                          >
                            {copiedApiKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </>
                      ) : (
                        <div className="flex-1 text-[11px] text-slate-400 italic">
                          Key not stored. Click &ldquo;Regenerate API Key&rdquo; to generate &amp; reveal key.
                        </div>
                      )}
                    </div>
                    {editPCNewApiKey && (
                      <p className="text-[10px] text-emerald-600 font-medium">New API key generated and ready to copy!</p>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Terminal Name</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Station Number</label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={editStationNumber}
                    onChange={(e) => setEditStationNumber(e.target.value)}
                    placeholder="e.g. 4"
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Platform</label>
                  <select
                    value={editPlatform}
                    onChange={(e) => setEditPlatform(e.target.value as ApiSystemPlatform)}
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none appearance-none cursor-pointer uppercase"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">System Type (sets hourly rate)</label>
                <select
                  value={editSystemTypeId}
                  onChange={(e) => setEditSystemTypeId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none appearance-none cursor-pointer"
                >
                  <option value="">-- None (no rate assigned) --</option>
                  {systemTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} — {formatCurrency(parseFloat(t.hourlyBaseRate).toFixed(2), currency)}/hr</option>
                  ))}
                  <option value={CUSTOM_RATE_VALUE}>Custom (enter rate)...</option>
                </select>
                {editSystemTypeId === CUSTOM_RATE_VALUE ? (
                  <div className="pt-2 space-y-1">
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">₹</span>
                      <input
                        required
                        type="number"
                        min="1"
                        step="0.01"
                        autoFocus
                        value={editCustomRate}
                        onChange={(e) => setEditCustomRate(e.target.value)}
                        placeholder="e.g. 150"
                        className="w-full pl-6 pr-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 font-mono"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">/hr</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Creates a new pricing tier just for this rate — it won't affect other terminals.</p>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400 pt-1">Pricing is tied to the system type, not the individual terminal — reassign the tier to change this station's hourly rate.</p>
                )}
              </div>

              <div className="flex space-x-3 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setEditPCId(null)} className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-500/10 disabled:opacity-50"
                >
                  {editSubmitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Add Terminal — streamlined, name/platform/type up front, hardware details tucked behind Advanced */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden max-h-[90vh] overflow-y-auto"
          >
            <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-start justify-between sticky top-0">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">Add New Terminal</h3>
                <p className="text-xs text-slate-400 mt-1">Registers a new gaming station and issues its API key.</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Terminal Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="e.g. Station 07"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Station Number</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={9999}
                    value={newStationNumber}
                    onChange={(e) => setNewStationNumber(parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Platform</label>
                  <select
                    value={newPlatform}
                    onChange={(e) => setNewPlatform(e.target.value as ApiSystemPlatform)}
                    className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none appearance-none cursor-pointer uppercase"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">System Type (sets hourly rate)</label>
                <select
                  value={newSystemTypeId}
                  onChange={(e) => setNewSystemTypeId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none appearance-none cursor-pointer"
                >
                  <option value="">-- None (no rate assigned yet) --</option>
                  {systemTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} — {formatCurrency(parseFloat(t.hourlyBaseRate).toFixed(2), currency)}/hr</option>
                  ))}
                  <option value={CUSTOM_RATE_VALUE}>Custom (enter rate)...</option>
                </select>
                {newSystemTypeId === CUSTOM_RATE_VALUE && (
                  <div className="pt-2 space-y-1">
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">₹</span>
                      <input
                        required
                        type="number"
                        min="1"
                        step="0.01"
                        autoFocus
                        value={newCustomRate}
                        onChange={(e) => setNewCustomRate(e.target.value)}
                        placeholder="e.g. 150"
                        className="w-full pl-6 pr-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 font-mono"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">/hr</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Creates a new pricing tier just for this rate.</p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600"
              >
                <span>Advanced (network, hardware specs)</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
              </button>

              {showAdvanced && (
                <div className="space-y-3 border border-slate-100 rounded-lg p-3 bg-slate-50/50">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">IP Address</label>
                      <input value={newIp} onChange={(e) => setNewIp(e.target.value)} placeholder="192.168.1.20" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none font-mono" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">MAC Address</label>
                      <input value={newMac} onChange={(e) => setNewMac(e.target.value)} placeholder="AA:BB:CC:00:11:22" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none font-mono" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">CPU</label>
                      <input value={newCpu} onChange={(e) => setNewCpu(e.target.value)} placeholder="Ryzen 7 5800X" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">GPU</label>
                      <input value={newGpu} onChange={(e) => setNewGpu(e.target.value)} placeholder="RTX 4070" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">RAM</label>
                      <input value={newRam} onChange={(e) => setNewRam(e.target.value)} placeholder="32GB DDR5" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Monitor</label>
                      <input value={newMonitor} onChange={(e) => setNewMonitor(e.target.value)} placeholder="27&quot; 165Hz" className="w-full px-3 py-1.5 border border-slate-200 text-xs rounded-lg bg-white focus:outline-none" />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex space-x-3 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50">
                  Cancel
                </button>
                <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-500/10">
                  Register Terminal
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Reveal System ID + API key — shown exactly once, on create or regenerate.
          These are the exact two values the PC Client installer asks for
          ("System ID (this specific PC)" and "Agent API Key") — surfacing
          both together here means nobody has to hunt for the System ID
          separately when pairing the physical machine. */}
      {revealedApiKey && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-amber-50">
              <h3 className="text-base font-bold text-slate-900 font-display flex items-center gap-2"><KeyRound className="w-4 h-4 text-amber-600" />Terminal Connection Details</h3>
              <p className="text-xs text-amber-700 mt-1">Save these now — the API key will not be shown again. Enter both into the PC Client installer on this station.</p>
            </div>
            <div className="p-5 space-y-3">
              {revealedSystemId && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">System ID</label>
                  <div className="flex items-center gap-2 bg-slate-900 text-indigo-300 font-mono text-xs rounded-lg p-3 break-all">
                    <span className="flex-1">{revealedSystemId}</span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(revealedSystemId)}
                      className="text-slate-400 hover:text-white shrink-0"
                      title="Copy to clipboard"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Agent API Key</label>
                <div className="flex items-center gap-2 bg-slate-900 text-emerald-400 font-mono text-xs rounded-lg p-3 break-all">
                  <span className="flex-1">{revealedApiKey}</span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(revealedApiKey)}
                    className="text-slate-400 hover:text-white shrink-0"
                    title="Copy to clipboard"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <button
                onClick={() => { setRevealedApiKey(null); setRevealedSystemId(null); }}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold"
              >
                Done — I've saved it
              </button>
            </div>
          </motion.div>
        </div>
      )}
      {/* MODAL: Manage Station Games, Apps & Executable Paths */}
      {stationGamesPC && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-2xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-indigo-600" />
                  Station Games &amp; Apps — {stationGamesPC.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure which games and apps are installed on this station and their local executable path on this machine.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStationGamesPC(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-5 pt-2 gap-2">
              <button
                type="button"
                onClick={() => setStationModalTab("games")}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-all ${
                  stationModalTab === "games"
                    ? "bg-white text-indigo-600 border-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800 border-transparent"
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Games ({stationGames.filter(g => g.isInstalled).length}/{stationGames.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setStationModalTab("apps")}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-all ${
                  stationModalTab === "apps"
                    ? "bg-white text-indigo-600 border-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800 border-transparent"
                }`}
              >
                <AppWindow className="w-3.5 h-3.5" />
                <span>Apps ({stationApps.filter(a => a.isInstalled).length}/{stationApps.length})</span>
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={`Filter ${stationModalTab} by name or category...`}
                  value={stationGamesSearch}
                  onChange={(e) => setStationGamesSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-sans"
                />
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {stationModalTab === "games" ? (
                loadingStationGames ? (
                  <div className="py-12 flex flex-col items-center justify-center text-slate-400 space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                    <span className="text-xs">Loading games for this station...</span>
                  </div>
                ) : stationGames.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400">
                    No games found in the game library. Add games in the Game Library tab first.
                  </div>
                ) : (
                  stationGames
                    .filter(g =>
                      g.name.toLowerCase().includes(stationGamesSearch.toLowerCase()) ||
                      (g.genre && g.genre.toLowerCase().includes(stationGamesSearch.toLowerCase()))
                    )
                    .map(game => {
                      const isSaving = savingStationGameId === game.id;
                      const path = stationGamePaths[game.id] ?? (game.executablePath || "");

                      return (
                        <div
                          key={game.id}
                          className={`p-3.5 rounded-lg border transition-all ${
                            game.isInstalled
                              ? "bg-white border-indigo-200 shadow-sm"
                              : "bg-slate-50/50 border-slate-200 opacity-80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <input
                                type="checkbox"
                                id={`station-game-${game.id}`}
                                checked={game.isInstalled}
                                onChange={() => handleToggleStationGame(game)}
                                disabled={isSaving}
                                className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                              />
                              <label
                                htmlFor={`station-game-${game.id}`}
                                className="text-xs font-bold text-slate-900 cursor-pointer truncate"
                              >
                                {game.name}
                              </label>
                              {game.genre && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
                                  {game.genre}
                                </span>
                              )}
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              game.isInstalled ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"
                            }`}>
                              {game.isInstalled ? "Installed" : "Not Installed"}
                            </span>
                          </div>

                          {/* Station Path Input */}
                          <div className="pl-6.5 mt-2 space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center justify-between">
                              <span>Station Executable Path</span>
                              <span className="text-[10px] text-slate-400 font-normal">Press Enter or click Save</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={path}
                                placeholder="e.g. C:\Games\Valorant\live\ShooterGame\Binaries\Win64\VALORANT-Win64-Shipping.exe"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setStationGamePaths(prev => ({ ...prev, [game.id]: val }));
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveStationGamePath(game.id);
                                  }
                                }}
                                disabled={isSaving}
                                className="flex-1 px-3 py-1.5 bg-white border border-slate-200 text-xs rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                              />

                              <button
                                type="button"
                                onClick={() => handleSaveStationGamePath(game.id)}
                                disabled={isSaving}
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 shrink-0 disabled:opacity-50"
                              >
                                {isSaving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )
              ) : (
                loadingStationApps ? (
                  <div className="py-12 flex flex-col items-center justify-center text-slate-400 space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                    <span className="text-xs">Loading apps for this station...</span>
                  </div>
                ) : stationApps.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400">
                    No apps found in the app library. Add apps in the Apps tab first.
                  </div>
                ) : (
                  stationApps
                    .filter(a =>
                      a.name.toLowerCase().includes(stationGamesSearch.toLowerCase()) ||
                      (a.category && a.category.toLowerCase().includes(stationGamesSearch.toLowerCase()))
                    )
                    .map(app => {
                      const isSaving = savingStationAppId === app.id;
                      const path = stationAppPaths[app.id] ?? (app.executablePath || "");

                      return (
                        <div
                          key={app.id}
                          className={`p-3.5 rounded-lg border transition-all ${
                            app.isInstalled
                              ? "bg-white border-indigo-200 shadow-sm"
                              : "bg-slate-50/50 border-slate-200 opacity-80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <input
                                type="checkbox"
                                id={`station-app-${app.id}`}
                                checked={app.isInstalled}
                                onChange={() => handleToggleStationApp(app)}
                                disabled={isSaving}
                                className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                              />
                              <label
                                htmlFor={`station-app-${app.id}`}
                                className="text-xs font-bold text-slate-900 cursor-pointer truncate"
                              >
                                {app.name}
                              </label>
                              {app.category && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
                                  {app.category}
                                </span>
                              )}
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              app.isInstalled ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"
                            }`}>
                              {app.isInstalled ? "Installed" : "Not Installed"}
                            </span>
                          </div>

                          {/* Station Path Input */}
                          <div className="pl-6.5 mt-2 space-y-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center justify-between">
                              <span>Station Executable Path</span>
                              <span className="text-[10px] text-slate-400 font-normal">Press Enter or click Save</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={path}
                                placeholder="e.g. C:\Program Files\Google\Chrome\Application\chrome.exe"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setStationAppPaths(prev => ({ ...prev, [app.id]: val }));
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveStationAppPath(app.id);
                                  }
                                }}
                                disabled={isSaving}
                                className="flex-1 px-3 py-1.5 bg-white border border-slate-200 text-xs rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                              />

                              <button
                                type="button"
                                onClick={() => handleSaveStationAppPath(app.id)}
                                disabled={isSaving}
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 shrink-0 disabled:opacity-50"
                              >
                                {isSaving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setStationGamesPC(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL: Force Logout Confirmation */}
      {forceLogoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-amber-50 rounded-lg text-amber-600">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Force Logout Player</h3>
                  <p className="text-xs text-slate-500">{forceLogoutTarget.name}</p>
                </div>
              </div>
              <button
                onClick={() => setForceLogoutTarget(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Log out <span className="font-semibold text-slate-800">{forceLogoutTarget.currentUser || "current player"}</span> from <span className="font-semibold text-slate-800">{forceLogoutTarget.name}</span>?
              </p>
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200/60 text-xs text-amber-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  <span>Software Logout Only</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  This ends the active session in GameCentral, releases the station, and settles billing immediately. It <strong>does NOT</strong> lock or sign out the Windows OS account.
                </p>
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setForceLogoutTarget(null)}
                className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onForceLogoutPC && forceLogoutTarget) {
                    onForceLogoutPC(forceLogoutTarget.id);
                  }
                  setForceLogoutTarget(null);
                }}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Confirm Logout</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL: Power Off / Power On Confirmation */}
      {powerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-lg bg-red-50 text-red-600">
                  <Power className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Turn Station Off</h3>
                  <p className="text-xs text-slate-500">{powerTarget.pc.name}</p>
                </div>
              </div>
              <button
                onClick={() => setPowerTarget(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {(
                <>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    This will physically send an OS shutdown command (<code className="bg-slate-100 px-1 py-0.5 rounded text-[11px]">shutdown /s /f</code>) to <span className="font-semibold text-slate-800">{powerTarget.pc.name}</span>.
                  </p>
                  {powerTarget.pc.activeSessionId && (
                    <div className="p-3 bg-red-50 rounded-xl border border-red-200/60 text-xs text-red-800 space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Active Player Detected</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        <span className="font-semibold">{powerTarget.pc.currentUser || "A player"}</span> is currently playing. Confirming will end their session, bill play time, and then shut down the station.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setPowerTarget(null)}
                className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onPowerTogglePC && powerTarget) {
                    onPowerTogglePC(powerTarget.pc.id);
                  }
                  setPowerTarget(null);
                }}
                className="px-4 py-2 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 bg-red-600 hover:bg-red-700"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Turn Station Off</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* USB & Peripherals Modal */}
      {peripheralModalPC && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <Usb className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    USB &amp; Peripherals — {peripheralModalPC.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Live connected devices and plug/unplug audit log
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPeripheralModalPC(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Currently Connected ({peripheralConnected.length})
                </h4>
                {peripheralConnected.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">
                    No peripherals reported for this station yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {peripheralConnected.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className={`flex items-center justify-between p-2.5 rounded-lg border text-xs ${
                          dev.category === "usb_storage"
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : "bg-slate-50 border-slate-200 text-slate-800"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{dev.name}</p>
                          <p className="text-[10px] opacity-70 font-mono truncate">
                            {dev.category.toUpperCase()}
                            {dev.vendorId && dev.productId ? ` · VID:${dev.vendorId} PID:${dev.productId}` : ""}
                            {dev.port ? ` · ${dev.port}` : ""}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700 shrink-0">
                          Connected
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Recent Plug / Unplug Events
                  </h4>
                  {peripheralModalLoading && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                  )}
                </div>
                {peripheralEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">
                    No plug or unplug events recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {peripheralEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-start justify-between gap-3 p-2.5 rounded-lg border border-slate-100 bg-white text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                ev.action === "removed"
                                  ? "bg-red-100 text-red-700"
                                  : ev.category === "usb_storage"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-blue-100 text-blue-700"
                              }`}
                            >
                              {ev.action === "removed" ? "Removed" : "Plugged In"}
                            </span>
                            <span className="font-semibold text-slate-800 truncate">
                              {ev.deviceName}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1">
                            {ev.category}
                            {ev.userName ? ` · Player: ${ev.userName}` : " · Idle station"}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
