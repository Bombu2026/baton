//! The security.txt embedded by `solana_security_txt::security_txt!`. A
//! deployable build (`mainnet` or `devnet`) refuses to compile while a field
//! still says "placeholder"; this test checks the detection itself.

use baton_pot::{constants::contains_text, SECURITY_TXT};

const BEGIN: &str = "=======BEGIN SECURITY.TXT V1=======\0";
const END: &str = "=======END SECURITY.TXT V1=======\0";

fn field(name: &str) -> Option<&'static str> {
    let body = SECURITY_TXT.strip_prefix(BEGIN)?.strip_suffix(END)?;
    let parts: Vec<&str> = body.split('\0').collect();
    parts
        .chunks(2)
        .find(|pair| pair[0] == name)
        .map(|pair| pair[1])
}

#[test]
fn security_txt_has_the_markers_and_the_required_fields() {
    assert!(SECURITY_TXT.starts_with(BEGIN));
    assert!(SECURITY_TXT.ends_with(END));
    assert_eq!(field("name"), Some("baton_pot"));
    for required in ["project_url", "contacts", "policy"] {
        assert!(
            field(required).is_some_and(|value| !value.is_empty()),
            "{required}"
        );
    }
}

const REPOSITORY: &str = "https://github.com/Bombu2026/baton";

#[test]
fn devnet_build_points_to_the_public_repository() {
    if !cfg!(feature = "devnet") {
        return;
    }
    let contact = format!("link:{REPOSITORY}");
    assert_eq!(field("contacts"), Some(contact.as_str()));
    assert_eq!(field("project_url"), Some(REPOSITORY));
    assert_eq!(field("policy"), Some(REPOSITORY));
    assert_eq!(field("source_code"), Some(REPOSITORY));
    assert!(!contains_text(SECURITY_TXT, "placeholder"));
}

#[test]
fn other_builds_keep_blocking_placeholders() {
    assert_eq!(
        contains_text(SECURITY_TXT, "placeholder"),
        !cfg!(feature = "devnet")
    );
}

#[test]
fn placeholder_detection_finds_substrings_only() {
    assert!(contains_text("a placeholder b", "placeholder"));
    assert!(!contains_text("contacts: email:x", "placeholder"));
    assert!(!contains_text("place", "placeholder"));
    assert!(contains_text("anything", ""));
}
