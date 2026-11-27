import { useState } from "react";
import {
  FilePlus2, UploadCloud, ShieldCheck, CheckCircle2,
  AlertCircle, Loader2, FileText, X, QrCode, Download, ExternalLink
} from "lucide-react";
import { api } from "./api";
import "./IssueCredential.css";

export default function IssueCredential() {
  const [form, setForm] = useState({
    credential_id: "",
    student_id: "",
    institution_id: "",
    degree: "",
    graduation_year: String(new Date().getFullYear()),
  });

  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [qrResult, setQrResult] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState("");

  function updateField(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    setError("");
    setResult(null);
    setQrResult(null);
    setQrError("");
  }

  function selectFile(selectedFile) {
    if (!selectedFile) return;

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("File size must not exceed 10 MB.");
      return;
    }

    if (selectedFile.size === 0) {
      setError("The selected file is empty.");
      return;
    }

    setFile(selectedFile);
    setError("");
    setResult(null);
    setQrResult(null);
    setQrError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setQrResult(null);
    setQrError("");

    if (!file) {
      setError("Please upload the certificate file.");
      return;
    }

    setLoading(true);

    try {
      const payload = new FormData();

      Object.entries(form).forEach(([key, value]) => {
        payload.append(key, value.trim());
      });

      payload.append("certificate", file);

      const response = await api.issueCredential(payload);
      setResult(response);
    } catch (err) {
      setError(err.message || "Credential issuance failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }


  async function handleGenerateQR() {
    const credentialId = credential.credentialId || form.credential_id;

    if (!credentialId) {
      setQrError("Credential ID is missing.");
      return;
    }

    setQrLoading(true);
    setQrError("");

    try {
      const response = await api.createCredentialQR(credentialId);
      setQrResult(response);
    } catch (err) {
      setQrError(err.message || "Unable to generate the QR code.");
    } finally {
      setQrLoading(false);
    }
  }

  function resetForm() {
    setForm({
      credential_id: "",
      student_id: "",
      institution_id: "",
      degree: "",
      graduation_year: String(new Date().getFullYear()),
    });
    setFile(null);
    setError("");
    setResult(null);
    setQrResult(null);
    setQrError("");
  }

  const credential = result?.credential || {};

  return (
    <div className="issue-page">
      <div className="issue-heading">
        <div>
          <div className="issue-eyebrow">CREDENTIAL MANAGEMENT / NEW RECORD</div>
          <h2>Issue a new credential</h2>
          <p>Register an academic achievement and anchor its certificate fingerprint on Hyperledger Fabric.</p>
        </div>
        <div className="issue-heading-icon"><FilePlus2 size={25} /></div>
      </div>

      {result ? (
        <section className="issue-result">
          <div className="result-icon"><CheckCircle2 size={34} /></div>
          <div className="result-label">TRANSACTION CONFIRMED</div>
          <h2>Credential issued successfully</h2>
          <p className="result-description">
            The backend confirmed the credential issuance transaction.
          </p>

          <div className="result-details">
            <div><span>Credential ID</span><strong>{credential.credentialId || form.credential_id}</strong></div>
            <div><span>Student ID</span><strong>{credential.studentId || form.student_id}</strong></div>
            <div><span>Institution ID</span><strong>{credential.institutionId || form.institution_id}</strong></div>
            <div><span>Degree</span><strong>{credential.degree || form.degree}</strong></div>
            <div><span>Status</span><strong className="result-valid">{credential.status || "VALID"}</strong></div>
            <div className="hash-row">
              <span>Certificate SHA-256</span>
              <code>{result.certificateHash || credential.certificateHash || "Hash not returned by API"}</code>
            </div>
            {credential.issuedAt && (
              <div><span>Issued at</span><strong>{new Date(credential.issuedAt).toLocaleString()}</strong></div>
            )}
          </div>

          <div className="result-note">
            <ShieldCheck size={18} />
            The certificate file itself is not stored on the blockchain. Its SHA-256 fingerprint is used for future authenticity checks.
          </div>
          <section className="qr-panel">
            <div className="qr-panel-heading">
              <div className="qr-panel-icon"><QrCode size={21} /></div>
              <div>
                <h3>Public QR verification</h3>
                <p>Generate a QR code so a recipient can verify this credential without signing in.</p>
              </div>
            </div>

            {qrResult ? (
              <div className="qr-generated">
                <img
                  className="qr-image"
                  src={qrResult.qrImage}
                  alt="Credential verification QR code"
                />
                <div className="qr-success-label">
                  <ShieldCheck size={15} /> Secure QR generated
                </div>
                <p className="qr-expiry">
                  Expires: {qrResult.expiresAt ? new Date(qrResult.expiresAt).toLocaleString() : "Not specified"}
                </p>
                <div className="qr-actions">
                  <a
                    className="qr-action"
                    href={qrResult.qrImage}
                    download={`${credential.credentialId || form.credential_id}-verification-qr.png`}
                  >
                    <Download size={16} /> Download PNG
                  </a>
                  <a
                    className="qr-action secondary"
                    href={qrResult.verificationUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} /> Open verification
                  </a>
                </div>
                <button
                  className="qr-regenerate"
                  type="button"
                  onClick={handleGenerateQR}
                  disabled={qrLoading}
                >
                  {qrLoading ? <><Loader2 className="spin" size={15}/> Generating...</> : "Regenerate QR (invalidates previous code)"}
                </button>
              </div>
            ) : (
              <button
                className="issue-submit qr-generate-button"
                type="button"
                onClick={handleGenerateQR}
                disabled={qrLoading}
              >
                {qrLoading
                  ? <><Loader2 className="spin" size={17}/> Generating secure QR...</>
                  : <><QrCode size={17}/> Generate secure QR</>}
              </button>
            )}

            {qrError && (
              <div className="issue-error">
                <AlertCircle size={17}/> {qrError}
              </div>
            )}
          </section>
          <button className="issue-submit" onClick={resetForm}>
            <FilePlus2 size={17} /> Issue another credential
          </button>
        </section>
      ) : (
        <form className="issue-form panel" onSubmit={handleSubmit}>
          <div className="form-section-title">
            <div className="form-section-icon"><FileText size={19}/></div>
            <div><h3>Academic record information</h3><p>Enter the details exactly as they appear on the certificate.</p></div>
          </div>

          <div className="issue-fields">
            <label className="issue-field">
              <span>Credential ID <b>*</b></span>
              <input name="credential_id" value={form.credential_id} onChange={updateField} placeholder="e.g. CRED20261104002" required />
              <small>Use a unique ID for every credential.</small>
            </label>

            <label className="issue-field">
              <span>Student ID <b>*</b></span>
              <input name="student_id" value={form.student_id} onChange={updateField} placeholder="e.g. STU2002" required />
            </label>

            <label className="issue-field">
              <span>Institution ID <b>*</b></span>
              <input name="institution_id" value={form.institution_id} onChange={updateField} placeholder="e.g. INST001" required />
            </label>

            <label className="issue-field">
              <span>Degree / Program <b>*</b></span>
              <input name="degree" value={form.degree} onChange={updateField} placeholder="e.g. B.Tech Computer Science" required />
            </label>

            <label className="issue-field">
              <span>Graduation year <b>*</b></span>
              <input name="graduation_year" type="number" min="1950" max="2100" value={form.graduation_year} onChange={updateField} required />
            </label>
          </div>

          <div className="form-divider" />

          <div className="form-section-title">
            <div className="form-section-icon"><UploadCloud size={19}/></div>
            <div><h3>Certificate document</h3><p>Upload the original certificate file to calculate its SHA-256 fingerprint.</p></div>
          </div>

          <label
            className={`certificate-dropzone ${dragging ? "is-dragging" : ""} ${file ? "has-file" : ""}`}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              selectFile(event.dataTransfer.files?.[0]);
            }}
          >
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              onChange={event => selectFile(event.target.files?.[0])}
            />
            {file ? (
              <>
                <FileText size={27}/>
                <strong>{file.name}</strong>
                <span>{(file.size / 1024).toFixed(1)} KB · Ready for upload</span>
                <button type="button" className="remove-file" onClick={event => {
                  event.preventDefault();
                  setFile(null);
                }}><X size={15}/> Remove file</button>
              </>
            ) : (
              <>
                <UploadCloud size={30}/>
                <strong>Drop your certificate here or browse files</strong>
                <span>PDF, PNG, JPG or TXT · Maximum size 10 MB</span>
              </>
            )}
          </label>

          <div className="issue-security-note">
            <ShieldCheck size={18}/>
            <span><strong>Blockchain integrity protection</strong> The backend calculates a SHA-256 hash of the uploaded file. The hash and credential metadata are submitted to the Fabric network.</span>
          </div>

          {error && <div className="issue-error"><AlertCircle size={17}/>{error}</div>}

          <div className="issue-form-actions">
            <span><b>*</b> Required fields</span>
            <button className="issue-submit" type="submit" disabled={loading}>
              {loading ? <><Loader2 className="spin" size={17}/> Submitting transaction...</> : <><ShieldCheck size={17}/> Submit to blockchain</>}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
