(function () {
  var plugins = (window.Capacitor && window.Capacitor.Plugins) || {};
  var serverConfig = plugins.ServerConfig;
  var http = plugins.CapacitorHttp;

  var form = document.getElementById("connect");
  var input = document.getElementById("server");
  var submit = document.getElementById("submit");
  var error = document.getElementById("error");
  var warning = document.getElementById("warning");
  var recentSection = document.getElementById("recent-section");
  var recentList = document.getElementById("recent");

  function normalize(raw) {
    var value = raw.trim();
    if (!value) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "https://" + value;
    try {
      var url = new URL(value);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      return url.origin;
    } catch (_) {
      return null;
    }
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function updateWarning() {
    var url = normalize(input.value);
    warning.hidden = !(url && url.indexOf("http://") === 0);
  }

  // The connect screen runs on the shell's local origin, so the probe goes through native HTTP, not fetch.
  function probe(url) {
    return http
      .request({ url: url + "/api/v1/server-identity", method: "GET", connectTimeout: 8000, readTimeout: 8000 })
      .then(function (response) {
        var data = response.data;
        if (typeof data === "string") {
          try {
            data = JSON.parse(data);
          } catch (_) {
            data = null;
          }
        }
        if (response.status !== 200 || !data || data.product !== "bookorbit") {
          throw new Error("That address did not answer as a BookOrbit server.");
        }
      }, function (failure) {
        throw new Error("Could not reach the server" + (failure && failure.message ? ": " + failure.message : "."));
      });
  }

  function connect(url) {
    showError("");
    submit.disabled = true;
    submit.textContent = "Connecting...";
    return probe(url)
      .then(function () {
        return serverConfig.select({ url: url });
      })
      .catch(function (failure) {
        showError(failure.message);
        submit.disabled = false;
        submit.textContent = "Continue";
      });
  }

  function renderRecent(servers) {
    recentList.textContent = "";
    recentSection.hidden = servers.length === 0;
    servers.forEach(function (server) {
      var item = document.createElement("li");
      var open = document.createElement("button");
      open.type = "button";
      open.className = "server";
      open.textContent = server;
      open.addEventListener("click", function () {
        input.value = server;
        updateWarning();
        connect(server);
      });
      var forget = document.createElement("button");
      forget.type = "button";
      forget.className = "forget";
      forget.textContent = "Remove";
      forget.setAttribute("aria-label", "Remove " + server);
      forget.addEventListener("click", function () {
        serverConfig.forget({ url: server }).then(loadRecent);
      });
      item.appendChild(open);
      item.appendChild(forget);
      recentList.appendChild(item);
    });
  }

  function loadRecent() {
    return serverConfig.get().then(function (state) {
      var servers = state.recent || [];
      renderRecent(servers);
      if (!input.value && servers.length) {
        input.value = servers[0];
        updateWarning();
      }
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var url = normalize(input.value);
    if (!url) {
      showError("Enter a server address such as https://books.example.com");
      return;
    }
    connect(url);
  });
  input.addEventListener("input", updateWarning);

  if (!serverConfig || !http) {
    showError("This page only works inside the BookOrbit++ app.");
    submit.disabled = true;
    return;
  }
  loadRecent();
})();
