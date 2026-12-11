use std::fs;
use std::path::{Path, PathBuf};

use crate::NightingaleError;

use super::{PreparedSong, Record, import};

#[derive(Clone)]
pub struct PreparedLibrary {
    root: PathBuf,
}

pub(super) fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|c| c.is_ascii_hexdigit())
}

impl PreparedLibrary {
    pub fn new(root: PathBuf) -> Result<Self, NightingaleError> {
        fs::create_dir_all(&root)?;
        Ok(Self { root })
    }

    pub fn staging_path(&self) -> PathBuf {
        self.root.join(".import")
    }

    pub fn finish_import(&self, names: &[String]) -> Result<PreparedSong, NightingaleError> {
        self.finish_import_in_folder(names, "")
    }

    fn finish_import_in_folder(
        &self,
        names: &[String],
        folder: &str,
    ) -> Result<PreparedSong, NightingaleError> {
        let directory = self.staging_path();
        let mut hash = blake3::Hasher::new();
        let mut sorted_names = names.to_vec();
        sorted_names.sort();
        for name in &sorted_names {
            import::validate_import_name(name)?;
            hash.update(name.as_bytes());
            let mut file = fs::File::open(directory.join(name))?;
            hash.update_reader(&mut file)?;
        }
        let id = hash.finalize().to_hex()[..32].to_string();
        let mut record = import::prepare(&directory, names, &id)?;
        record.song.folder = folder.into();
        super::validation::validate(&record)?;
        fs::write(directory.join("song.json"), serde_json::to_vec(&record)?)?;
        let destination = self.root.join(&id);
        if destination.exists() {
            let existing = self.record(&id)?;
            if record.song.folder.is_empty() {
                record.song.folder = existing.song.folder;
                fs::write(directory.join("song.json"), serde_json::to_vec(&record)?)?;
            }
            fs::rename(directory.join("song.json"), destination.join("song.json"))?;
            fs::remove_dir_all(directory)?;
        } else {
            fs::rename(directory, destination)?;
        }
        Ok(record.song)
    }

    pub fn import_from(
        &self,
        directory: &Path,
        descriptor: &str,
        folder: &str,
    ) -> Result<PreparedSong, NightingaleError> {
        let names = import::required_import_files(directory, descriptor)?;
        let staging = self.staging_path();
        fs::create_dir(&staging)?;
        let result = (|| {
            for name in &names {
                let source = directory.join(name);
                if !fs::symlink_metadata(&source)?.is_file() {
                    return Err("Imported media must be regular files".into());
                }
                fs::rename(source, staging.join(name))?;
            }
            self.finish_import_in_folder(&names, folder)
        })();
        if staging.exists() {
            fs::remove_dir_all(staging)?;
        }
        result
    }

    pub fn list(&self) -> Result<Vec<PreparedSong>, NightingaleError> {
        let mut songs = Vec::new();
        for entry in fs::read_dir(&self.root)? {
            let entry = entry?;
            let id = entry.file_name().to_string_lossy().into_owned();
            if valid_id(&id) && entry.file_type()?.is_dir() {
                songs.push(self.record(&id)?.song);
            }
        }
        songs.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
        Ok(songs)
    }

    pub fn song(&self, id: &str) -> Result<PreparedSong, NightingaleError> {
        Ok(self.record(id)?.song)
    }

    pub fn remove(&self, id: &str) -> Result<(), NightingaleError> {
        self.record(id)?;
        fs::remove_dir_all(self.root.join(id))?;
        Ok(())
    }

    pub(super) fn directory(&self, id: &str) -> Result<PathBuf, NightingaleError> {
        if !valid_id(id) {
            return Err("Invalid imported song identifier".into());
        }
        let directory = fs::canonicalize(self.root.join(id))?;
        if !directory.starts_with(fs::canonicalize(&self.root)?) {
            return Err("Imported song is outside the library".into());
        }
        Ok(directory)
    }

    pub(super) fn record(&self, id: &str) -> Result<Record, NightingaleError> {
        let path = self.directory(id)?.join("song.json");
        let metadata = fs::symlink_metadata(&path)?;
        if !metadata.is_file() || metadata.len() > 20 * 1024 * 1024 {
            return Err("Invalid imported song record".into());
        }
        let mut record: Record = serde_json::from_slice(&fs::read(path)?)?;
        import::restore_metadata(&self.directory(id)?, &mut record)?;
        if record.song.id != id {
            return Err("Imported song identifier mismatch".into());
        }
        super::validation::validate(&record)?;
        Ok(record)
    }

    pub(super) fn media_path(&self, id: &str, name: &str) -> Result<PathBuf, NightingaleError> {
        import::validate_import_name(name)?;
        let directory = self.directory(id)?;
        let path = fs::canonicalize(directory.join(name))?;
        if !path.starts_with(&directory) || !Path::new(&path).is_file() {
            return Err("Media is outside the imported song".into());
        }
        Ok(path)
    }
}
