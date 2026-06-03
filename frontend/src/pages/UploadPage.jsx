import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useNavigate } from 'react-router-dom';
import { IoCloudUploadOutline, IoCloseOutline, IoDocumentOutline, IoImagesOutline } from 'react-icons/io5';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import toast from 'react-hot-toast';

const UploadPage = () => {
    const { token, dbUser, isVerified } = useAuth();
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        course: dbUser?.course || '',
        semester: dbUser?.semester || '',
        year: dbUser?.year || '',
        session: dbUser?.session || '',
        section: dbUser?.section || '',
        subject: '',
        teacher: '',
        description: '',
        tags: '',
    });
    const [files, setFiles] = useState([]);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);

    const onDrop = useCallback((acceptedFiles) => {
        const newFiles = acceptedFiles.map((f) => ({
            file: f,
            preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null,
            name: f.name,
            type: f.type,
            size: f.size,
        }));
        setFiles((prev) => [...prev, ...newFiles].slice(0, 10));
    }, []);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'application/pdf': ['.pdf'],
            'image/jpeg': ['.jpg', '.jpeg'],
            'image/png': ['.png'],
            'image/webp': ['.webp'],
        },
        maxSize: 10 * 1024 * 1024,
        maxFiles: 10,
        onDropRejected: (rejected) => {
            rejected.forEach((r) => {
                r.errors.forEach((e) => toast.error(e.message));
            });
        },
    });

    const removeFile = (index) => {
        setFiles((prev) => {
            const removed = prev[index];
            if (removed.preview) URL.revokeObjectURL(removed.preview);
            return prev.filter((_, i) => i !== index);
        });
    };

    const handleChange = (e) => {
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (files.length === 0) {
            toast.error('Please select at least one file');
            return;
        }
        if (!formData.subject) {
            toast.error('Subject is required');
            return;
        }
        if (!formData.section) {
            toast.error('Section is required');
            return;
        }

        setUploading(true);
        setUploadProgress(0);

        try {
            const fd = new FormData();
            files.forEach((f) => fd.append('files', f.file));
            Object.entries(formData).forEach(([k, v]) => {
                if (v) fd.append(k, v);
            });

            await api.post('/posts/upload', fd, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data',
                },
                onUploadProgress: (e) => {
                    const pct = Math.round((e.loaded / e.total) * 100);
                    setUploadProgress(pct);
                },
            });

            toast.success('Upload queued for processing!');
            navigate('/');
        } catch (err) {
            toast.error(err.message || 'Upload failed');
        }

        setUploading(false);
    };

    const formatSize = (bytes) => {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    return (
        <>
            <div className="page-header">Upload Notes</div>

            {!isVerified && (
                <div style={{
                    padding: '12px 16px',
                    background: 'rgba(255, 173, 31, 0.1)',
                    borderBottom: '1px solid var(--border-primary)',
                    color: 'var(--accent-warning)',
                    fontSize: '0.9rem',
                }}>
                    ⚠️ Your account is pending verification. You can upload once an admin verifies your account.
                </div>
            )}

            <form onSubmit={handleSubmit} style={{ padding: 16 }}>
                {/* File Dropzone */}
                <div {...getRootProps()} className={`dropzone ${isDragActive ? 'active' : ''}`}>
                    <input {...getInputProps()} id="file-upload-input" />
                    <div className="dropzone-icon"><IoCloudUploadOutline /></div>
                    <div className="dropzone-text">
                        {isDragActive ? 'Drop files here...' : 'Drag & drop files here, or click to select'}
                    </div>
                    <div className="dropzone-hint">PDF, JPEG, PNG, WebP • Max 10MB per file • Max 10 files</div>
                </div>

                {/* File Previews */}
                {files.length > 0 && (
                    <div className="preview-gallery">
                        {files.map((f, i) => (
                            <div key={i} className="preview-item">
                                {f.preview ? (
                                    <img src={f.preview} alt={f.name} />
                                ) : (
                                    <div className="preview-pdf-icon">
                                        <IoDocumentOutline />
                                        <span className="preview-pdf-name">{f.name}</span>
                                    </div>
                                )}
                                <button
                                    type="button"
                                    className="preview-item-remove"
                                    onClick={() => removeFile(i)}
                                >
                                    <IoCloseOutline />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {files.length > 0 && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 8 }}>
                        {files.length} file{files.length > 1 ? 's' : ''} selected •{' '}
                        {formatSize(files.reduce((sum, f) => sum + f.size, 0))} total
                    </div>
                )}

                {/* Form Fields */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 20 }}>
                    <div className="form-group">
                        <label className="form-label" htmlFor="upload-course">Course *</label>
                        <input
                            type="text" id="upload-course" name="course" className="form-input"
                            value={formData.course} onChange={handleChange} placeholder="e.g. B.Tech CSE"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label" htmlFor="upload-section">Section *</label>
                        <input
                            type="text" id="upload-section" name="section" className="form-input"
                            value={formData.section} onChange={handleChange} placeholder="e.g. CSE-A"
                            required
                        />
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <div className="form-group">
                        <label className="form-label" htmlFor="upload-semester">Semester</label>
                        <input
                            type="text" id="upload-semester" name="semester" className="form-input"
                            value={formData.semester} onChange={handleChange} placeholder="e.g. 4"
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label" htmlFor="upload-year">Year</label>
                        <input
                            type="text" id="upload-year" name="year" className="form-input"
                            value={formData.year} onChange={handleChange} placeholder="e.g. 2nd"
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label" htmlFor="upload-session">Session</label>
                        <input
                            type="text" id="upload-session" name="session" className="form-input"
                            value={formData.session} onChange={handleChange} placeholder="e.g. 2024-28"
                        />
                    </div>
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="upload-subject">Subject *</label>
                    <input
                        type="text" id="upload-subject" name="subject" className="form-input"
                        value={formData.subject} onChange={handleChange} placeholder="e.g. Data Structures"
                        required
                    />
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="upload-teacher">Teacher</label>
                    <input
                        type="text" id="upload-teacher" name="teacher" className="form-input"
                        value={formData.teacher} onChange={handleChange} placeholder="e.g. Dr. Sharma"
                    />
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="upload-description">Description</label>
                    <textarea
                        id="upload-description" name="description" className="form-input form-textarea"
                        value={formData.description} onChange={handleChange}
                        placeholder="What are these notes about?"
                        maxLength={2000}
                    />
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="upload-tags">Tags</label>
                    <input
                        type="text" id="upload-tags" name="tags" className="form-input"
                        value={formData.tags} onChange={handleChange}
                        placeholder="Comma separated, e.g. midterm, chapter3, important"
                    />
                </div>

                {/* Upload Progress */}
                {uploading && (
                    <div style={{ margin: '16px 0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                            <span>Uploading...</span>
                            <span>{uploadProgress}%</span>
                        </div>
                        <div className="upload-progress">
                            <div className="upload-progress-bar" style={{ width: `${uploadProgress}%` }} />
                        </div>
                    </div>
                )}

                <button
                    type="submit"
                    className="btn btn-accent btn-full btn-lg"
                    disabled={uploading || files.length === 0 || !isVerified}
                    style={{ marginTop: 8 }}
                    id="submit-upload"
                >
                    {uploading ? 'Uploading...' : 'Upload Notes'}
                </button>
            </form>
        </>
    );
};

export default UploadPage;
