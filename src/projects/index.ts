const queryParams = new URLSearchParams(location.search);
const requiredTags = queryParams.getAll("tag");
const projectElements = document.querySelectorAll<HTMLDivElement>(".project");
projectElements.forEach(projectElement => {
	const hasAllRequiredTags = requiredTags.find(tag => {
		return projectElement.querySelector(`.tag[data-tag-name="${tag}"]`) === null;
	}) === undefined;
	if (!hasAllRequiredTags) {
		projectElement.hidden = true;
	}
});
