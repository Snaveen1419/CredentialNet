import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users, UserPlus, Search, RefreshCw, ShieldCheck,
  UserCheck, UserX, X, AlertCircle, CheckCircle2,
  Building2, GraduationCap, BriefcaseBusiness
} from "lucide-react";
import { api } from "./api";
import "./UserManagement.css";

const EMPTY_FORM = {
  full_name: "",
  email: "",
  password: "",
  role: "STUDENT",
  institution_id: "",
  student_id: "",
};

function RoleBadge({ role }) {
  const value = String(role || "UNKNOWN").toUpperCase();
  return <span className={`um-role um-role-${value.toLowerCase()}`}>
    {value.replaceAll("_", " ")}
  </span>;
}

function StatusBadge({ active }) {
  return (
    <span className={`um-status ${active ? "active" : "inactive"}`}>
      <i />
      {active ? "ACTIVE" : "INACTIVE"}
    </span>
  );
}

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyUser, setBusyUser] = useState(null);

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);

    setError("");

    try {
      const [userResult, institutionResult] = await Promise.all([
        api.listAdminUsers(),
        api.listInstitutions(),
      ]);

      setUsers(Array.isArray(userResult.users) ? userResult.users : []);
      setInstitutions(
        Array.isArray(institutionResult.institutions)
          ? institutionResult.institutions
          : []
      );
    } catch (err) {
      setError(err.message || "Unable to load user management data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const counts = useMemo(() => ({
    total: users.length,
    active: users.filter(user => user.is_active).length,
    inactive: users.filter(user => !user.is_active).length,
    students: users.filter(user => user.role === "STUDENT").length,
    institutions: users.filter(user => user.role === "INSTITUTION").length,
    verifiers: users.filter(user => user.role === "VERIFIER").length,
  }), [users]);

  const filteredUsers = useMemo(() => users.filter(user => {
    const text = [
      user.full_name,
      user.email,
      user.role,
      user.institution_id,
      user.student_id,
    ].join(" ").toLowerCase();

    const matchesSearch = text.includes(search.toLowerCase());
    const matchesRole = roleFilter === "ALL" || user.role === roleFilter;
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "ACTIVE" ? user.is_active : !user.is_active);

    return matchesSearch && matchesRole && matchesStatus;
  }), [users, search, roleFilter, statusFilter]);

  const activeInstitutions = institutions.filter(
    item => String(item.status || "").toUpperCase() === "ACTIVE"
  );

  function updateField(event) {
    const { name, value } = event.target;
    setForm(current => ({ ...current, [name]: value }));
  }

  async function submitUser(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
      institution_id: form.role === "VERIFIER" ? null : form.institution_id,
      student_id: form.role === "STUDENT" ? form.student_id.trim() : null,
    };

    try {
      const result = await api.createAdminUser(payload);
      setNotice(result.message || "User account created successfully.");
      setForm(EMPTY_FORM);
      setShowForm(false);
      await loadData(true);
    } catch (err) {
      setError(err.message || "Unable to create user account.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(user) {
    const nextStatus = !user.is_active;

    if (!window.confirm(
      `${nextStatus ? "Activate" : "Deactivate"} the account for ${user.full_name}?`
    )) return;

    setBusyUser(user.id);
    setError("");
    setNotice("");

    try {
      await api.updateAdminUserStatus(user.id, nextStatus);
      setNotice(
        `${user.full_name}'s account is now ${nextStatus ? "active" : "inactive"}.`
      );
      await loadData(true);
    } catch (err) {
      setError(err.message || "Unable to update account status.");
    } finally {
      setBusyUser(null);
    }
  }

  return (
    <div className="um-page">
      <section className="um-heading">
        <div>
          <div className="um-eyebrow">
            <ShieldCheck size={14} /> NATIONAL ADMINISTRATION
          </div>
          <h1>User management</h1>
          <p>Manage platform access, academic identities and account permissions.</p>
        </div>

        <div className="um-heading-actions">
          <button
            className="um-secondary"
            onClick={() => loadData(true)}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? "um-spin" : ""} />
            Refresh
          </button>
          <button
            className="um-primary"
            onClick={() => {
              setShowForm(!showForm);
              setError("");
              setNotice("");
            }}
          >
            {showForm ? <X size={16} /> : <UserPlus size={16} />}
            {showForm ? "Close form" : "Create account"}
          </button>
        </div>
      </section>

      {notice && (
        <div className="um-alert success">
          <CheckCircle2 size={17} />
          {notice}
          <button onClick={() => setNotice("")}><X size={15} /></button>
        </div>
      )}

      {error && (
        <div className="um-alert error">
          <AlertCircle size={17} />
          {error}
          <button onClick={() => setError("")}><X size={15} /></button>
        </div>
      )}

      <section className="um-stats">
        <div className="um-stat">
          <span className="blue"><Users size={19} /></span>
          <div><small>Total accounts</small><strong>{counts.total}</strong><p>Registered users</p></div>
        </div>
        <div className="um-stat">
          <span className="green"><UserCheck size={19} /></span>
          <div><small>Active accounts</small><strong>{counts.active}</strong><p>Access enabled</p></div>
        </div>
        <div className="um-stat">
          <span className="red"><UserX size={19} /></span>
          <div><small>Inactive accounts</small><strong>{counts.inactive}</strong><p>Access disabled</p></div>
        </div>
        <div className="um-stat">
          <span className="purple"><GraduationCap size={19} /></span>
          <div><small>Student accounts</small><strong>{counts.students}</strong><p>Academic identities</p></div>
        </div>
      </section>

      {showForm && (
        <section className="um-form-panel">
          <div className="um-form-heading">
            <div>
              <h2>Create a platform account</h2>
              <p>New accounts are enabled immediately after successful creation.</p>
            </div>
            <span className="um-form-icon"><UserPlus size={19} /></span>
          </div>

          <form onSubmit={submitUser}>
            <div className="um-form-grid">
              <label>
                Full name
                <input
                  name="full_name"
                  value={form.full_name}
                  onChange={updateField}
                  placeholder="Enter full name"
                  minLength={2}
                  maxLength={150}
                  required
                />
              </label>

              <label>
                Email address
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={updateField}
                  placeholder="name@example.com"
                  maxLength={255}
                  required
                />
              </label>

              <label>
                Temporary password
                <input
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={updateField}
                  placeholder="Minimum 12 characters"
                  minLength={12}
                  maxLength={256}
                  autoComplete="new-password"
                  required
                />
              </label>

              <label>
                Account role
                <select name="role" value={form.role} onChange={updateField}>
                  <option value="STUDENT">Student</option>
                  <option value="INSTITUTION">Institution</option>
                  <option value="VERIFIER">Verifier</option>
                </select>
              </label>

              {form.role !== "VERIFIER" && (
                <label>
                  Academic institution
                  <select
                    name="institution_id"
                    value={form.institution_id}
                    onChange={updateField}
                    required
                  >
                    <option value="">Select an active institution</option>
                    {activeInstitutions.map(item => (
                      <option
                        key={item.institutionId || item.institution_id}
                        value={item.institutionId || item.institution_id}
                      >
                        {item.institutionName || item.institution_name}
                        {" · "}
                        {item.institutionId || item.institution_id}
                      </option>
                    ))}
                  </select>
                  {activeInstitutions.length === 0 && (
                    <small className="um-field-note">
                      No active institutions available. Activate an institution first.
                    </small>
                  )}
                </label>
              )}

              {form.role === "STUDENT" && (
                <label>
                  Student ID
                  <input
                    name="student_id"
                    value={form.student_id}
                    onChange={updateField}
                    placeholder="Enter university registration ID"
                    maxLength={100}
                    required
                  />
                </label>
              )}
            </div>

            <div className="um-form-footer">
              <p>
                <ShieldCheck size={14} />
                Passwords are securely hashed by the backend.
              </p>
              <button
                type="submit"
                className="um-primary"
                disabled={
                  submitting ||
                  (form.role !== "VERIFIER" && activeInstitutions.length === 0)
                }
              >
                {submitting ? "Creating..." : "Create account"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="um-directory">
        <div className="um-directory-heading">
          <div>
            <h2>Account directory</h2>
            <p>Review and manage registered CredentialNet users.</p>
          </div>
          <span className="um-record-count">{filteredUsers.length} records</span>
        </div>

        <div className="um-toolbar">
          <div className="um-search">
            <Search size={16} />
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search name, email, student or institution ID"
            />
          </div>

          <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="ALL">All roles</option>
            <option value="NATIONAL_ADMIN">National Admin</option>
            <option value="INSTITUTION">Institution</option>
            <option value="STUDENT">Student</option>
            <option value="VERIFIER">Verifier</option>
          </select>

          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>

        <div className="um-table-wrap">
          <table className="um-table">
            <thead>
              <tr>
                <th>USER</th>
                <th>ROLE</th>
                <th>INSTITUTION / STUDENT ID</th>
                <th>STATUS</th>
                <th>CREATED</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" className="um-empty">Loading accounts...</td></tr>
              ) : filteredUsers.length === 0 ? (
                <tr><td colSpan="6" className="um-empty">No matching accounts found.</td></tr>
              ) : filteredUsers.map(user => (
                <tr key={user.id}>
                  <td>
                    <div className="um-user-cell">
                      <span className="um-avatar">
                        {(user.full_name || "U").trim().charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <strong>{user.full_name}</strong>
                        <small>{user.email}</small>
                      </div>
                    </div>
                  </td>
                  <td><RoleBadge role={user.role} /></td>
                  <td>
                    <div className="um-linked">
                      {user.institution_id || "—"}
                      {user.student_id && <small>Student: {user.student_id}</small>}
                    </div>
                  </td>
                  <td><StatusBadge active={user.is_active} /></td>
                  <td>
                    {user.created_at
                      ? new Date(user.created_at).toLocaleDateString("en-IN")
                      : "—"}
                  </td>
                  <td>
                    {user.role === "NATIONAL_ADMIN" ? (
                      <span className="um-protected">Protected</span>
                    ) : (
                      <button
                        className={`um-action ${user.is_active ? "deactivate" : "activate"}`}
                        onClick={() => toggleStatus(user)}
                        disabled={busyUser === user.id}
                      >
                        {busyUser === user.id
                          ? "Updating..."
                          : user.is_active ? "Deactivate" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="um-security-note">
        <ShieldCheck size={17} />
        <div>
          <strong>Role-based access protection</strong>
          <p>Only National Administrators can create accounts or change account status. Password hashes are never displayed.</p>
        </div>
      </div>
    </div>
  );
}
