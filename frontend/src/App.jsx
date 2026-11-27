import { useEffect, useState } from "react";
import { api, getToken } from "./api";
import Login from "./Login";
import PublicCredentialVerify from "./PublicCredentialVerify";
import IssueCredential from "./IssueCredential";
import VerifyCredential from "./VerifyCredential";
import Credentials from "./Credentials";
import ActivityLogs from "./ActivityLogs";
import Institutions from "./Institutions";
import UserManagement from "./UserManagement";
import TransactionExplorer from "./TransactionExplorer";
import {
  Activity, ArrowDownRight, ArrowUpRight, Award, Bell,
  Blocks, ChevronDown, CircleHelp, Clock3, FileCheck2,
  FilePlus2, LayoutDashboard, Menu, Search, Settings,
  ShieldCheck, Users, UserCog, X, Zap, LogOut
} from "lucide-react";
import "./App.css";

const activities = [
  { id: "CRD-2026-001", name: "BTech Computer Science", institution: "Alliance University", date: "04 Nov 2026", status: "Verified" },
  { id: "CRD-2026-002", name: "BTech Information Technology", institution: "National Institute of Technology", date: "03 Nov 2026", status: "Revoked" },
  { id: "CRD-2026-003", name: "Master of Computer Applications", institution: "University of Technology", date: "02 Nov 2026", status: "Verified" },
  { id: "CRD-2026-004", name: "Bachelor of Commerce", institution: "City College", date: "01 Nov 2026", status: "Pending" },
];

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Credentials", icon: Award },
  { label: "Issue Credential", icon: FilePlus2 },
  { label: "Verify Credential", icon: ShieldCheck },
  { label: "Institutions", icon: Users },
  { label: "Blockchain Explorer", icon: Blocks },
];

function AuthenticatedApp() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [active, setActive] = useState("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [fabricHealth, setFabricHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState("");
  const [credentialCount, setCredentialCount] = useState(null);
  const [registryRecords, setRegistryRecords] = useState([]);

  // Restore the signed-in user and handle expired sessions.
  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      if (!getToken()) {
        if (mounted) setAuthLoading(false);
        return;
      }

      try {
        const result = await api.me();
        if (mounted) setUser(result.user || result);
      } catch {
        api.logout();
        if (mounted) setUser(null);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }

    const handleUnauthorized = () => {
      if (mounted) {
        setUser(null);
        setActive("Overview");
      }
    };

    window.addEventListener("credentialnet:unauthorized", handleUnauthorized);
    restoreSession();

    return () => {
      mounted = false;
      window.removeEventListener("credentialnet:unauthorized", handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadHealth() {
      try {
        const result = await api.health();
        if (active) {
          setFabricHealth(result);
          setHealthError("");
        }
      } catch (error) {
        if (active) setHealthError(error.message);
      } finally {
        if (active) setHealthLoading(false);
      }
    }

    loadHealth();
    const interval = setInterval(loadHealth, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setRegistryRecords([]);
      setCredentialCount(null);
      return;
    }

    let mounted = true;

    async function loadRegistry() {
      try {
        const result = await api.listCredentials();
        const records = Array.isArray(result.credentials)
          ? result.credentials
          : [];

        if (mounted) {
          setRegistryRecords(records);
          setCredentialCount(result.count ?? records.length);
        }
      } catch (error) {
        console.error("Unable to load credential registry:", error);
      }
    }

    loadRegistry();
    const interval = setInterval(loadRegistry, 15000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [user]);

  const gateway = fabricHealth?.fabric_gateway;
  const fabricConnected = gateway?.fabric === "connected";

  const validCount = registryRecords.filter(
    item => String(item.status).toUpperCase() === "VALID"
  ).length;

  const revokedCount = registryRecords.filter(
    item => String(item.status).toUpperCase() === "REVOKED"
  ).length;

  const filtered = [...registryRecords]
    .sort((a, b) => new Date(b.issuedAt || 0) - new Date(a.issuedAt || 0))
    .filter(item =>
      `${item.credentialId} ${item.studentId} ${item.institutionId} ${item.degree}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );

  const role = user?.role;
  const roleNavigation = {
    NATIONAL_ADMIN: navigation.map(item => item.label),
    INSTITUTION: [
      "Overview", "Credentials", "Issue Credential",
      "Verify Credential", "Blockchain Explorer"
    ],
    STUDENT: ["Overview", "Credentials", "Verify Credential"],
    VERIFIER: ["Verify Credential"],
  };

  const visibleNavigation = navigation.filter(item =>
    (roleNavigation[role] || []).includes(item.label)
  );

  const isAdmin = role === "NATIONAL_ADMIN";
  const canIssue = isAdmin || role === "INSTITUTION";
  const initials = user?.full_name
    ?.trim()
    .split(/\\s+/)
    .slice(0, 2)
    .map(part => part[0])
    .join("")
    .toUpperCase() || "CN";

  function handleLogout() {
    api.logout();
    setUser(null);
    setActive("Overview");
    setMobileOpen(false);
  }

  if (authLoading) {
    return (
      <div className="auth-loading-screen">
        <div className="auth-loading-mark"><Blocks size={27} /></div>
        <strong>CredentialNet</strong>
        <span>Restoring secure session...</span>
      </div>
    );
  }

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  return (
    <div className="app-shell">
      {mobileOpen && <div className="mobile-overlay" onClick={() => setMobileOpen(false)} />}

      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Blocks size={23} /></div>
          <div>
            <div className="brand-name">Credential<span>Net</span></div>
            <div className="brand-caption">NATIONAL CREDENTIAL NETWORK</div>
          </div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)}><X size={19}/></button>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="navigation">
          {visibleNavigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${active === label ? "active" : ""}`}
              onClick={() => { setActive(label); setMobileOpen(false); }}
            >
              <Icon size={18} />
              <span>{label}</span>
              {label === "Credentials" && <span className="nav-count">{credentialCount ?? "—"}</span>}
            </button>
          ))}
        </nav>

        <div className="workspace-label system-label">SYSTEM</div>
        <nav className="navigation">
          {isAdmin && (
            <>
              <button
                className={`nav-item ${active === "User Management" ? "active" : ""}`}
                onClick={() => setActive("User Management")}
              >
                <UserCog size={18}/><span>User Management</span>
              </button>
              <button className={`nav-item ${active === "Activity Logs" ? "active" : ""}`} onClick={() => setActive("Activity Logs")}>
                <Activity size={18}/><span>Activity Logs</span>
              </button>
              <button className={`nav-item ${active === "Settings" ? "active" : ""}`} onClick={() => setActive("Settings")}>
                <Settings size={18}/><span>Settings</span>
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="network-card">
            <div className="network-heading"><span className="live-dot"/> Network status</div>
            <div className="network-status">Fabric network online</div>
            <div className="network-detail">credentialchannel · 2 peers</div>
          </div>
          <div className="profile">
            <div className="avatar">{initials}</div>
            <div className="profile-info">
              <strong>{user.full_name}</strong>
              <span>{String(role || "").replaceAll("_", " ")}</span>
            </div>
            <button
              className="profile-logout"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setMobileOpen(true)}><Menu size={21}/></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="system-pill">
              <span className="live-dot" style={{background: fabricConnected ? "#24c88a" : "#ef6464"}}/>
              {healthLoading ? "Checking Fabric..." :
                fabricConnected ? "Fabric connected" : "Fabric unavailable"}
            </div>
            <button className="icon-button" aria-label="Search"><Search size={19}/></button>
            <button className="icon-button notification" aria-label="Notifications"><Bell size={19}/><i/></button>
            <div className="top-avatar">{initials}</div>
          </div>
        </header>

        <div className="content">
          {active === "Credentials" ? (
            <Credentials />
          ) : active === "Verify Credential" ? (
            <VerifyCredential />
          ) : active === "Issue Credential" ? (
            <IssueCredential />
          ) : active === "User Management" && isAdmin ? (
            <UserManagement />
          ) : active === "Activity Logs" && isAdmin ? (
            <ActivityLogs />
          ) : active === "Institutions" ? (
            <Institutions />
          ) : active === "Blockchain Explorer" ? (
            <TransactionExplorer />
          ) : active === "Overview" ? (
            <>
          <section className="welcome-row">
            <div>
              <div className="eyebrow">TUESDAY, 04 NOVEMBER 2026</div>
              <h1>{active === "Overview" ? `Welcome, ${user.full_name.split(" ")[0]}` : active}</h1>
              <p>Monitor academic credentials and blockchain verification activity.</p>
            </div>
            {canIssue && (
              <button className="primary-button" onClick={() => setActive("Issue Credential")}>
                <FilePlus2 size={17}/> Issue new credential
              </button>
            )}
          </section>

          <section className="blockchain-banner">
            <div className="banner-icon"><Blocks size={23}/></div>
            <div className="banner-copy">
              <strong>
                {healthLoading ? "Checking Hyperledger Fabric..." :
                  fabricConnected ? "Hyperledger Fabric connected" :
                  "Hyperledger Fabric unavailable"}
              </strong>
              <span>
                {healthError || (gateway
                  ? `${gateway.service} · ${gateway.channel} · ${gateway.chaincode}`
                  : "Waiting for backend health response.")}
              </span>
            </div>
            <div className="banner-meta">
              <span className="live-dot" style={{background: fabricConnected ? "#24c88a" : "#ef6464"}}/>
              {healthLoading ? "CHECKING" : fabricConnected ? "CONNECTED" : "OFFLINE"}
            </div>
            <div className="banner-channel">
              CHANNEL <strong>{gateway?.channel || "Unavailable"}</strong>
            </div>
          </section>

          <section className="section-heading">
            <div><h2>Network overview</h2><p>A snapshot of your credential ecosystem</p></div>
            <button className="period-button">Last 30 days <ChevronDown size={15}/></button>
          </section>

          <section className="stats-grid">
            <StatCard icon={<FileCheck2/>} label="Total credentials" value={registryRecords.length} change="LIVE" note="Fabric ledger records" tone="blue"/>
            <StatCard icon={<ShieldCheck/>} label="Valid credentials" value={validCount} change="LIVE" note="Currently valid" tone="green"/>
            <StatCard icon={<Award/>} label="Revoked credentials" value={revokedCount} change="LIVE" note="Revoked on ledger" tone="purple"/>
            <StatCard icon={<Blocks/>} label="Fabric network" value={fabricConnected ? "Online" : "Offline"} change="LIVE" note={gateway?.channel || "Connection status"} tone="orange"/>
          </section>

          <section className="middle-grid">
            <div className="panel activity-panel">
              <div className="panel-heading">
                <div><h2>Credential activity</h2><p>Recent activity across the network</p></div>
                <button className="text-button" onClick={() => setActive("Credentials")}>View all <ArrowUpRight size={15}/></button>
              </div>
              <div className="activity-chart">
                <div className="chart-y-labels"><span>300</span><span>200</span><span>100</span><span>0</span></div>
                <div className="chart-body">
                  <div className="chart-grid-lines"><i/><i/><i/><i/></div>
                  <div className="chart-bars">
                    {[42,57,48,70,61,83,66,92,73,87,64,100].map((height, i) => (
                      <div className="bar-group" key={i}>
                        <div className="bar bar-primary" style={{height: `${height}%`}}/>
                        <div className="bar bar-secondary" style={{height: `${Math.max(12,height-25)}%`}}/>
                      </div>
                    ))}
                  </div>
                  <div className="chart-x-labels"><span>May</span><span>Jun</span><span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span></div>
                </div>
              </div>
              <div className="chart-legend"><span><i className="legend-blue"/> Issued credentials</span><span><i className="legend-cyan"/> Verified credentials</span></div>
            </div>

            <div className="panel integrity-panel">
              <div className="panel-heading"><div><h2>Network integrity</h2><p>Blockchain health monitoring</p></div><span className="integrity-icon"><ShieldCheck size={19}/></span></div>
              <div className="integrity-score">
                <strong style={{fontSize: "22px", color: fabricConnected ? "#62d4a2" : "#f18c8c"}}>
                  {healthLoading ? "Checking..." : fabricConnected ? "Connected" : "Unavailable"}
                </strong>
                <span className="score-label">Live Fabric Gateway connection</span>
              </div>
              <div className="integrity-track">
                <span style={{width: fabricConnected ? "100%" : "0%"}}/>
              </div>
              <div className="integrity-row">
                <span>Channel</span><strong>{gateway?.channel || "Unknown"}</strong>
              </div>
              <div className="integrity-row">
                <span>Chaincode</span><strong>{gateway?.chaincode || "Unknown"}</strong>
              </div>
              <div className="integrity-row">
                <span>Ledger query</span><strong>{gateway?.ledgerQuery || "Unavailable"}</strong>
              </div>
              <div className="integrity-footer"><Clock3 size={14}/> Last checked just now</div>
            </div>
          </section>

          <section className="panel table-panel">
            <div className="panel-heading table-heading">
              <div><h2>Recent credentials</h2><p>Latest credential records on the network</p></div>
              <div className="table-tools">
                <div className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search credentials"/></div>
                <button className="text-button" onClick={() => setActive("Credentials")}>View all <ArrowUpRight size={15}/></button>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th>CREDENTIAL ID</th><th>PROGRAM / DEGREE</th><th>INSTITUTION</th><th>ISSUED DATE</th><th>STATUS</th></tr></thead>
                <tbody>
                  {filtered.slice(0, 5).map(item => {
                    const issuedDate = item.issuedAt
                      ? new Date(item.issuedAt)
                      : null;
                    const dateLabel = issuedDate && !Number.isNaN(issuedDate.getTime())
                      ? issuedDate.toLocaleDateString("en-IN", {
                          day: "2-digit", month: "short", year: "numeric"
                        })
                      : "Not available";
                    const status = String(item.status || "UNKNOWN").toUpperCase();

                    return (
                      <tr key={item.credentialId}>
                        <td className="credential-id">{item.credentialId}</td>
                        <td>{item.degree || "Not available"}</td>
                        <td>{item.institutionId || "Not available"}</td>
                        <td>{dateLabel}</td>
                        <td><span className={`status status-${status.toLowerCase()}`}><i/>{status}</span></td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && <tr><td colSpan="5" className="empty-state">No matching blockchain records found.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="quick-actions">
            <div><h2>Quick actions</h2><p>Common tasks for your workspace</p></div>
            <div className="quick-action-list">
              {canIssue && (
                <button onClick={() => setActive("Issue Credential")}><span className="quick-icon blue-bg"><FilePlus2/></span><span><strong>Issue credential</strong><small>Create a new academic record</small></span><ArrowUpRight size={17}/></button>
              )}
              <button onClick={() => setActive("Verify Credential")}><span className="quick-icon green-bg"><ShieldCheck/></span><span><strong>Verify credential</strong><small>Check certificate authenticity</small></span><ArrowUpRight size={17}/></button>
              {isAdmin && (
                <button onClick={() => setActive("Institutions")}><span className="quick-icon purple-bg"><Users/></span><span><strong>Manage institutions</strong><small>Review registered institutions</small></span><ArrowUpRight size={17}/></button>
              )}
            </div>
          </section>

          <footer className="footer"><span>© 2026 CredentialNet · National Academic Credential Verification Network</span><span><CircleHelp size={14}/> Help & support</span></footer>
            </>
          ) : (
            <section className="panel" style={{padding: "28px", minHeight: "220px"}}>
              <h2>{active}</h2>
              <p style={{color: "#91a1b8"}}>This workspace section will be connected to live CredentialNet data in the next development stage.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function StatCard({icon, label, value, change, note, tone}) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-change"><span><ArrowUpRight size={14}/>{change}</span> {note}</div>
    </div>
  );
}

function App() {
  const pathname = window.location.pathname;

  if (pathname === "/verify" || pathname.startsWith("/verify/")) {
    const encodedToken = pathname.slice("/verify/".length).split("/")[0];

    let token = "";
    try {
      token = decodeURIComponent(encodedToken);
    } catch {
      token = "";
    }

    return <PublicCredentialVerify token={token} />;
  }

  return <AuthenticatedApp />;
}

export default App;
