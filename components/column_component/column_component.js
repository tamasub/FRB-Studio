/* DOM-only column layout component. Data and persistence are owned by the caller. */
(function(g){'use strict';g.FRBColumnComponent={render(children){const node=document.createElement('span');node.className='frb-layout-column';node.append(...children);return node;}};})(window);
