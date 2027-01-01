fn main() {
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        res.set_manifest_file("koma-desktop.manifest");
        // Uncomment once you add an .ico file at export/assets/koma.ico:
        // res.set_icon("assets/koma.ico");
        if let Err(err) = res.compile() {
            println!("cargo:warning=winres compile skipped: {err}");
        }
    }
}
