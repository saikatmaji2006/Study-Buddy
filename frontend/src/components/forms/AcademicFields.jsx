import { useEffect, useState } from 'react';
import api from '../../api/axios';

export default function AcademicFields({ prefix, course, semester, onChange }) {
    const [options, setOptions] = useState([]);
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        api.get('/auth/semesters', { signal: controller.signal })
            .then(({ data }) => { if (!controller.signal.aborted) setOptions(data.semesters || []); })
            .catch(() => { if (!controller.signal.aborted) setError('Academic options unavailable. Please reload.'); });
        return () => controller.abort();
    }, []);
    const courses = [...new Set(options.map(option => option.course))];
    const selectedCourse = /^b[.\s]*tech[.\s]*cse$/i.test(course || '') ? 'Btech CSE' : course;
    const semesters = options.filter(option => option.course === selectedCourse);
    return <>
        <div className="form-group">
            <label className="form-label" htmlFor={prefix + '-course'}>Course *</label>
            <select id={prefix + '-course'} name="course" className="form-input" value={selectedCourse || ''} required
                onChange={event => { onChange(event); onChange({ target: { name: 'semester', value: '' } }); }}>
                <option value="">Select course</option>
                {courses.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
        </div>
        <div className="form-group">
            <label className="form-label" htmlFor={prefix + '-semester'}>Semester *</label>
            <select id={prefix + '-semester'} name="semester" className="form-input" value={semester || ''} onChange={onChange} required disabled={!courses.includes(selectedCourse)}>
                <option value="">Select semester</option>
                {semesters.map(option => <option key={option.semester} value={option.semester}>Semester {option.semester}</option>)}
            </select>
        </div>
        {error && <p role="alert">{error}</p>}
    </>;
}
