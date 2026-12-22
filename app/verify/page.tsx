import {InvalidVerificationNameError, VerificationUnavailableError, verifyByName} from "@/lib/verify-certificate";
import Link from "next/link";
import { io } from "next/cache";
import { getLinkedInCertificateUrl } from "@/lib/linkedin";

export default async function VerifyPage({searchParams,}:
{ searchParams: Promise<{ name?: string }> }) {

    const { name } = await searchParams

    if (typeof name !== "string") {
        return <p>Missing name.</p>
    }

    await io()
    let result: boolean
    try {
        result = await verifyByName(name)
    } catch (error) {
        if (error instanceof InvalidVerificationNameError || error instanceof VerificationUnavailableError) {
            return <p>{error.message}</p>
        }
        throw error
    }

    return (
        <main className="min-h-dvh px-4 pt-12 sm:px-12">
            <div className="max-w-3xl">
                <hc-heading level={1} className="block text-left">
                    Name: {name}
                </hc-heading>

                <div className="mt-2">
                    {result ? (
                        /*<div>
                            <hc-badge color="green">
                                Verified
                            </hc-badge>
                            <hc-icon className={"ml-1"} glyph={"badge-check"} size={"24"} style={{color: "var(--hc-green)"}}></hc-icon>
                            <VerifiedDescription name={name}/>
                        </div>*/
                        <Verified name={name}/>
                    ) : (
                        <Unverified name={name}/>
                    )}
                </div>
            </div>

        </main>
    )
}

function VerifiedDescription({ name }: { name: string }) {
    return(
        <p className="hc-lead">We certify that <hc-gradient-text>{name}</hc-gradient-text> is a Trusted Organizer within the Hack Club community.</p>
    )
}

function Verified({name}:{name: string}){

    const url = getLinkedInCertificateUrl({
        //certId: name,
        certUrl: `https://verifier.haven.hackclub.com//verify?name=${encodeURIComponent(name)}`,
        issueYear: 2026,
        issueMonth: 12,
    });

    return(
        <div>
            <hc-callout tone="tip" icon={"badge-check"} heading={`Trusted Organizer status verified!`}>
                We certify that {" "}
                <hc-gradient-text>{name}</hc-gradient-text>
                {" "} is a Trusted Organizer within the Hack Club community.
            </hc-callout>
            <hc-wave className="mt-12 sm:mt-16" fill="transparent" line></hc-wave>

            <hc-button href={url} target="_blank" className="linkedin-button">
                <hc-icon slot="start" glyph="linkedin" size="24"></hc-icon>
                Add to LinkedIn
            </hc-button>
            {/*<p className="hc-lead">If you want to add this certificate to linkedin, click {" "}*/}
            {/*    <Link href={url} target="_blank" rel="noopener noreferrer">here</Link>*/}
            {/*</p>*/}
        </div>

    )
}

function Unverified({name}: { name: string }) {
    return (
        <hc-callout tone="danger" heading={`${name} is not a Trusted Organizer`}>
            <hc-gradient-text>{name}</hc-gradient-text> is not in our system.
            If you think that this was a mistake, contact {" "}
            <Link href={"https://hackclub.enterprise.slack.com/archives/D0CTNPMBSK0"}
                  target="_blank"
                  rel="noopener noreferrer"
            >
                barnav
            </Link>
            {" "} for help
        </hc-callout>
    )
}

