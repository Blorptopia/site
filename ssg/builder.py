import asyncio
import logging
import pydantic
from pathlib import Path
import shutil
import typing
import jinja2
from uuid import uuid7
import json
import sys
from collections import defaultdict

from jinja2.ext import DebugExtension

from .models.post import PostMetadata
from .models.project import ProjectMetadata, ProjectsMetadata

_log = logging.getLogger(__name__)
ProjectMetadataAdapter = pydantic.TypeAdapter(ProjectMetadata)
PostMetadataAdapter = pydantic.TypeAdapter(PostMetadata)

async def build_site(root_path: Path, public_origin: str, *, keep_build_root: bool = False, live_reload: bool = False, vite_output: bool = False) -> None:
	dist_path = root_path / "dist"
	source_path = root_path / "src"
	
	# The temporary path used for each build instance
	# This is where things like the vite root is kept
	build_root = root_path / f".build-root-{uuid7()}"
	build_root.mkdir()
	
	try:
		context = _BuildContext(source_path, build_root, public_origin, live_reload=live_reload, vite_output=vite_output)
		
		# Copy over assets needed to build html pages
		await context.copy_over_assets()

		# Render "static" pages that have no metadata connection
		context.render_template(source_path / "contact/index.html")

		# Render blogs
		per_post_metadata: dict[str, PostMetadata] = {}
		for post_path in (source_path / "posts").glob("*"):
			if not post_path.is_dir():
				continue
			metadata_path = post_path / "metadata.json"
			slug = post_path.name
			if not metadata_path.is_file():
				_log.warning("metadata.json missing for post %s", slug)
				continue
			with metadata_path.open(encoding="utf-8") as f:
				per_post_metadata[slug] = PostMetadataAdapter.validate_json(f.read())
		[context.render_post(slug, metadata) for slug, metadata in per_post_metadata.items()]

		# Render the post index
		context.render_template(
			source_path / "posts" / "index.html",
			context={
				"per_post_metadata": per_post_metadata,
			}
		)
		
		# Render projects
		with (source_path / "projects" / "metadata.json").open(encoding="utf-8") as f:
			# TODO: Validate against model
			projects_metadata = json.load(f)
		per_project_metadata: dict[str, ProjectMetadata] = {}
		for project_path in (source_path / "projects").glob("*"):
			if not project_path.is_dir():
				continue
			metadata_path = project_path / "metadata.json"
			slug = project_path.name
			if not metadata_path.is_file():
				_log.warning("metadata.json missing for post %s", slug)
				continue
			with metadata_path.open(encoding="utf-8") as f:
				per_project_metadata[slug] = ProjectMetadataAdapter.validate_json(f.read())
		[context.render_project(slug, metadata, projects_metadata, per_post_metadata) for slug, metadata in per_project_metadata.items()]

		# Render the project index
		projects_per_year: defaultdict[int, dict[str, ProjectMetadata]] = defaultdict(dict)
		for project_slug, metadata in per_project_metadata.items():
			year = int(metadata["created_at"].split("-")[0])
			projects_per_year[year][project_slug] = metadata
		context.render_template(
			source_path / "projects" / "index.html",
			context={
				"projects_per_year": projects_per_year,
				"per_project_metadata": per_project_metadata,
				"projects_metadata": projects_metadata
			}
		)

		# Render the site index
		context.render_template(
			source_path / "index.html",
			context={
				"per_project_metadata": per_project_metadata,
				"projects_metadata": projects_metadata,
				"ld_json": json.dumps(context.create_index_graph())
			}
		)

		# Create "metadata" files like atom feeds and sitemap
		context.render_sitemap()
		context.render_template(source_path / "atom.xml", output_path=Path("public/atom.xml"), context={"per_post_metadata": per_post_metadata})
		context.render_template(source_path / "robots.txt", output_path=Path("public/robots.txt"))

		# Compile it all into one vite distribution bundle.
		await context.build_dist_bundle(dist_path)
	finally:
		if not keep_build_root:
			shutil.rmtree(build_root)


class _BuildContext:
	"""
	The context for one instance of a build

	This cannot be reused across builds

	Arguments:
		source_path:
			The source of templates and content to build
		build_root:
			The per-instance path used for temporary files

			This needs to be inside the scope of the package.json
			It is the callers responsibility to clean this up after building
		public_origin:
			The origin the site will be served on
		live_reload:
			If live reload is enabled
		vite_output:
			If vite output should be printed out as received
	"""
	def __init__(
			self,
			source_path: Path,
			build_root: Path,
			public_origin: str,
			*,
			live_reload: bool = False,
			vite_output: bool = False
		) -> None:
		self._source_path = source_path
		self._vite_root: Path = build_root / "vite"
		self._public_origin: str = public_origin
		self._live_reload = live_reload
		self._vite_output = vite_output
		self._jinja_environment = jinja2.Environment(
			loader=jinja2.FileSystemLoader(source_path),
			extensions=[
				DebugExtension
			]
		)

	async def copy_over_assets(self) -> None:
		"""
		Copies over assets needed for building static files

		This will overwrite files if there is a conflict, so you should call this early in the process
		"""
		for path in self._source_path.glob("**/*"):
			if not path.is_file():
				continue
			allowed_suffixes = ["ts", "css", "png", "jpg", "jpeg", "svg", "webp", "mp4", "ico"]
			if path.suffix[1:] not in allowed_suffixes:
				continue
			_log.debug("copying over %s to vite root", path)
			destination_path = self._vite_root / path.relative_to(self._source_path)
			destination_path.parent.mkdir(parents=True, exist_ok=True)
			shutil.copy(path, destination_path)

	def render_template(self, template_path: Path, context: dict[str, typing.Any] | None = None, output_path: Path | None = None) -> None:
		"""
		Renders a template from the template path to the vite directory
		
		Additional context:
			len:
				The stdlib :func:`len` function
			Path:
				The pathlib :func:`Path` class
			ssg:
				template_name:
					The name of the template
				template_path:
					The template path passed into this function
				open_relative:
					A function that allows you to open a file relative to the template's parent directory
				live_reload:
					If live reload is enabled
				public_origin:
					The origin the site will be served on

		Arguments:
			template_path:
				The path of the template to render

				This needs to be inside the :attr:`_source_path` or this will raise a :exc:`ValueError`
			context:
				Additional context to pass to the template

				This function will mutate this!
			output_path:
				A path relative to the :attr:`_vite_root` where the rendered file will be written

				If this is :data:`None`, the file will be rendered at where it is relative to the :attr:`_root_path`
		Raises:
			ValueError:
				The template path was not inside the :attr:`_source_path`
		"""
		template_path_relative_to_source = template_path.relative_to(self._source_path)
		_log.debug("rendering template %s", template_path_relative_to_source)
		# We replace window's backslashes with forward slashes as jinja2 only supports forward slashes
		template_name = str(template_path_relative_to_source).replace("\\", "/")

		template = self._jinja_environment.get_template(template_name)
		
		context = context or {}
		context.update({
			"len": len,
			"Path": Path,
			"ssg": {
				"template_name": template_name,
				"template_path": template_path,
				"open_relative": lambda sub_path: open(template_path.parent / sub_path),
				"live_reload": self._live_reload,
				"public_origin": self._public_origin
			},
		})

		output = template.render(**context)
		
		if output_path is None:
			output_path = self._vite_root / template_path_relative_to_source
		else:
			output_path = self._vite_root / output_path
		output_path.parent.mkdir(parents=True, exist_ok=True)
		# Encoding is specified explicitly as windows uses cp1252 by default which breaks both vite and the build output 
		with output_path.open("w+", encoding="utf-8") as f:
			f.write(output)
		_log.debug("rendered template %s", template_path_relative_to_source)

	def render_sitemap(self) -> None:
		"""
		Renders a sitemap into the vite build root
		
		This will discover pages through the files in the vite build root, so make sure to render those *before* calling this.
		"""
		html_paths = self._vite_root.glob("**/*.html")
		page_urls = [self._get_page_url_for(html_path) for html_path in html_paths]
		self.render_template(
			Path("src/sitemap.xml"),
			context={
				"page_urls": page_urls
			},
			# Vite doesn't put pages in the dist folder unless it is in the entrypoints (which requires it to be a HTML file)
			# or if it's in the public folder, in which case it will be copied without the public part of the path to the dist folder
			output_path=Path("public/sitemap.xml")
		)

	def render_post(self, slug: str, metadata: PostMetadata) -> None:
		self.render_template(self._source_path / "posts" / slug / "index.html", context={"post_metadata": metadata, "ld_json": json.dumps(self.create_blog_post_graph(slug, metadata))})
	def render_project(self, slug: str, metadata: ProjectMetadata, projects_metadata: ProjectsMetadata, per_post_metadata: dict[str, PostMetadata]) -> None:
		self.render_template(
			self._source_path / "projects" / slug / "index.html",
			context={
				"project_metadata": metadata,
				"projects_metadata": projects_metadata,
				"per_post_metadata": per_post_metadata
			}
		)

	def _get_page_url_for(self, path: Path) -> str:
		relative_to_vite_root = path.relative_to(self._vite_root)
		if relative_to_vite_root.name == "index.html":
			url = str(relative_to_vite_root.parent)
			if url == ".":
				return self._public_origin
			return self._public_origin + "/" + url + "/"
		else:
			return self._public_origin + "/" + str(relative_to_vite_root)

	async def build_dist_bundle(self, dist_path: Path) -> None:
		"""
		Builds the vite root into a folder that can be distributed on static file hosts

		Arguments:
			dist_path:
				The path to put the files into
		"""
		entrypoints = [str(path.relative_to(self._vite_root)) for path in self._vite_root.glob("**/*.html")]
		_log.debug("entrypoints: %s", entrypoints)

		with (self._vite_root / "vite.config.js").open("w+") as f:
			vite_config = {
				"mode": "mpa",
				"build": {
					"rollupOptions": {
						"input": entrypoints
					},
					"outDir": str(dist_path.absolute()),
					"emptyOutDir": True,
					"sourcemap": True
				}
			}
			f.write(f"export default {json.dumps(vite_config)}")
		_log.debug("spawning vite with VITE_ROOT: %s", str(self._vite_root.absolute()))

		if sys.platform == "win32":
			args = [
				"npm.cmd",
				"run",
				"--",
				"vite-windows",
				"build", 
			]
		else:
			args = [
				"npm",
				"run",
				"--",
				"vite-linux",
				"build", 
			]

		if self._vite_output:
			process = await asyncio.create_subprocess_exec(
				*args,
				cwd=self._vite_root,
			)
		else:
			process = await asyncio.create_subprocess_exec(
				*args,
				cwd=self._vite_root,
				stdout=asyncio.subprocess.PIPE,
				stderr=asyncio.subprocess.PIPE,
			)
		exit_code = await process.wait()
		if exit_code != 0:
			if not self._vite_output:
				assert process.stdout is not None, "we captured the stdout"
				assert process.stderr is not None, "we captured the stderr"
				stdout = await process.stdout.read()
				stderr = await process.stderr.read()
				print(stdout.decode())
				print(stderr.decode())
			raise RuntimeError(f"vite exited with {exit_code} exit code")
	
	def create_index_graph(self) -> typing.Any:
		"""
		Creates an LD-JSON graph for the index page
		"""
		profile_page = {
			"@type": "ProfilePage",
			"@id": f"{self._public_origin}/#profile-page",
			"name": "Blorptopia",
			"mainEntity": {
				"@type": "Person",
				"name": "Blorptopia",
				"url": f"{self._public_origin}/#person"
			},
			"about": {
				"@type": "Person",
				"name": "Blorptopia",
				"url": f"{self._public_origin}/#person"
			}
		}
		person = {
			"@type": "Person",
			"@id": f"{self._public_origin}/#person",
			"name": "Blorptopia",
			"sameAs": [
				"https://blorptopia.itch.io",
				"https://itch.io/profile/blorptopia",
				"https://github.com/Blorptopia"
			]
		}
		return {
			"@context": "https://schema.org",
			"@graph": [
				profile_page,
				person
			]
		}
	def create_blog_post_graph(self, post_slug: str, post: PostMetadata) -> typing.Any:
		"""
		Creates an LD-JSON graph for a blog post
		"""
		article: dict[str, typing.Any] = {
			"@type": "BlogPosting",
			"@id": f"{self._public_origin}/posts/{post_slug}#post",
			"headline": post["title"],
			"description": post["summary"],
			"abstract": post["summary"],
			"author": {
				"@type": "Person",
				"name": "Blorptopia",
				"url": f"{self._public_origin}/#person"
			}
		}
		if "published_at" in post:
			article["datePublished"] = post["published_at"]
		if "updated_at" in post:
			article["dateModified"] = post["updated_at"]
		return {
			"@context": "https://schema.org",
			"@graph": [
				article
			]
		}



