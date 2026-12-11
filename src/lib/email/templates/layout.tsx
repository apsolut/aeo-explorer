import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

export function EmailLayout({
  preview,
  heading,
  children,
}: {
  preview: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#f5f5f5", fontFamily: "Arial, sans-serif" }}>
        <Container
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 8,
            margin: "40px auto",
            maxWidth: 480,
            padding: "32px 40px",
          }}
        >
          <Heading as="h1" style={{ fontSize: 20, margin: "0 0 16px" }}>
            {heading}
          </Heading>
          <Section>{children}</Section>
          <Text style={{ color: "#888888", fontSize: 13, marginTop: 32 }}>
            apsolut-starter · you receive this because of activity in your workspace
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailButton({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      style={{
        backgroundColor: "#111111",
        borderRadius: 6,
        color: "#ffffff",
        display: "inline-block",
        fontSize: 14,
        padding: "10px 18px",
        textDecoration: "none",
      }}
    >
      {label}
    </a>
  );
}
