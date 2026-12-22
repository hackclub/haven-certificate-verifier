'use client'

export default function Home() {
    return (
        <main className="certificate-layout grid min-h-dvh w-full grid-rows-[auto_1fr] justify-items-center px-4 sm:px-8">

            <header className="flex w-full max-w-4xl flex-col items-center text-center">
                <hc-heading level={1} size="title" className="hero-title">
                    Verify a Trusted Organizer Certificate
                </hc-heading>
            </header>

            <form action="/verify" method="get" className="my-8 flex w-full max-w-md flex-col gap-6 self-center"
                  onKeyDown={(event) => {
                      if (
                          event.key === "Enter" &&
                          event.target instanceof HTMLElement &&
                          event.target.tagName === "HC-INPUT" &&
                          !event.nativeEvent.isComposing
                      ) {
                          event.preventDefault()
                          event.currentTarget.requestSubmit()
                      }
                  }}>
                <hc-input
                    label="Name"
                    name="name"
                    placeholder="Enter the name on the certificate"
                    required
                    className="w-full"
                />

                <hc-button arrow type="submit" className="self-center">
                    Verify
                </hc-button>
            </form>
        </main>
    )
}
