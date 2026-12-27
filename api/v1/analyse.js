// Share the stateless engine, request size limits and validation errors with the Worker.
import service from '../../hosted/worker.mjs'
export default {
  fetch(request){
    if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}})
    return service.fetch(request)
  }
}
