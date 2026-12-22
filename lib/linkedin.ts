export function getLinkedInCertificateUrl(cert: {
    //certId: string;
    certUrl: string;
    issueYear: number;
    issueMonth: number;
}) {
    const params = new URLSearchParams({
        startTask: "Hack Club Trusted Organizer",
        name: "Hack Club Trusted Organizer",
        organizationId: "18031480",
        //certId: cert.certId,
        certUrl: cert.certUrl,
        issueYear: String(cert.issueYear),
        issueMonth: String(cert.issueMonth),
    });

    return `https://www.linkedin.com/profile/add?${params}`;
}