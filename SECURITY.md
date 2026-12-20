# Security

Please report suspected vulnerabilities privately using the repository's GitHub Security advisories feature when available. Include the affected route or component, reproduction steps, and the potential impact. Use synthetic test data and avoid accessing other users' content or disrupting shared services.

StudyBuddy uses Firebase token verification, account status and role checks, bounded request validation, Redis rate limiting, malware scanning, moderation, and authenticated media URLs. Signed media links have a limited lifetime. The project uses dependency audits and isolated regression tests; these checks do not constitute a formal security certification.

Keep service credentials in local ignored environment files or a deployment secret manager. Rotate exposed credentials promptly.
