// Read the public CV, bio and project order together for each Eleventy build.
// Keeping the call inside this function lets a long-running preview consume
// the current YAML files, including changes outside the src directory.
module.exports = function resume() {
    return require("../../_resumes/_lib/render-web.js").render();
};
