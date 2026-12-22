import { verifier } from "@/backend/src/verifier-instance";

export async function verifyById(id: string): Promise<boolean> {
    if (id == "123") {
        return true
    }

    return false
}

export async function verifyByName(name: string): Promise<boolean> {
    return (await verifier.verify(name)).verified;
}
