(function(){(function(){const i="__STREAMGRAB__";window.addEventListener("message",e=>{if(e.source!==window||!e.data||e.data.source!==i)return;const{type:t,url:r,title:s}=e.data;try{t==="M3U8_DETECTED"&&r&&chrome.runtime.sendMessage({type:"M3U8_DETECTED",url:r}),t==="PAGE_INFO"&&s&&chrome.runtime.sendMessage({type:"PAGE_INFO",title:s})}catch{}})})();
})()
